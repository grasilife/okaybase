import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import {
  OkayError,
  OkayErrorCode,
  type AiChatRequest,
  type AiUsage,
  type AppManifest,
  type Permission,
} from '@okaybase/protocol'
import { AiProxy, MemorySecretStore, type AiStreamChunk, type SecretStore } from './ai-proxy.js'
import { AuditLogger } from './audit.js'
import { CasStore } from './cas.js'
import { LocalMcpServer } from './mcp-bridge.js'
import { PackageManager } from './package-manager.js'
import { PermissionEngine, type PermissionConfirmFn } from './permissions.js'
import { LocalSyncDb, getDefaultAppSyncDir, normalizeProfileId } from './sync-client.js'
import {
  ToolchainManager,
  type FfmpegRunOptions,
  type PythonRunOptions,
  type RunCommandResult,
} from './toolchain-manager.js'

export interface OkayRuntimeOptions {
  rootDir: string
  profileId?: string
  secrets?: SecretStore
  cloudUrl?: string
  byokBaseUrl?: string
  allowSystemBootstrap?: boolean
  confirmPermission?: PermissionConfirmFn
  inMemoryDb?: boolean
}

export interface LocalFnContext {
  appId: string
  traceId: string
  signal: AbortSignal
  emitProgress: (percent: number, message?: string) => void
  fs: {
    resolvePath: (targetPath: string) => string
    readText: (targetPath: string) => Promise<string>
    writeText: (targetPath: string, content: string) => Promise<string>
    writeBytes: (targetPath: string, data: Buffer | Uint8Array) => Promise<string>
    exists: (targetPath: string) => Promise<boolean>
    listDir: (targetPath?: string) => Promise<string[]>
    toMediaUrl: (absOrRelPath: string) => string
  }
  tools: {
    ffmpeg: {
      run: (args: string[], opts?: Omit<FfmpegRunOptions, 'signal'>) => Promise<RunCommandResult>
    }
    python: {
      ensureVenv: (opts?: { pythonVersion?: string; packages?: string[] }) => Promise<{
        venvDir: string
        pythonPath: string
      }>
      run: (
        script: { code?: string; filePath?: string },
        args?: string[],
        opts?: Omit<PythonRunOptions, 'signal'>,
      ) => Promise<RunCommandResult>
    }
  }
  ai: {
    chatStream: (
      req: AiChatRequest,
      onChunk?: (chunk: AiStreamChunk) => void,
    ) => Promise<{ text: string; usage: AiUsage; provider: 'platform' | 'byok' }>
  }
  db: {
    upsert: (table: string, id: string, data: Record<string, unknown>) => Promise<unknown>
    get: (table: string, id: string) => Promise<unknown>
    list: (table: string) => Promise<unknown[]>
    remove: (table: string, id: string) => Promise<void>
  }
}

export interface LocalHandlerDefinition {
  __okayLocalMeta?: {
    name?: string
    permissions?: Permission[]
    runtimes?: AppManifest['runtimes']
  }
  handler?: (args: { input: unknown; ctx: LocalFnContext }) => Promise<unknown>
}

export class OkayRuntime {
  readonly rootDir: string
  readonly cas: CasStore
  readonly permissions: PermissionEngine
  readonly audit: AuditLogger
  readonly packages: PackageManager
  readonly toolchains: ToolchainManager
  readonly ai: AiProxy
  readonly mcp: LocalMcpServer
  private readonly syncDbs = new Map<string, LocalSyncDb>()
  private readonly confirmPermission?: PermissionConfirmFn
  private readonly inMemoryDb: boolean
  private profileId: string

  constructor(opts: OkayRuntimeOptions) {
    this.rootDir = path.resolve(opts.rootDir)
    fs.mkdirSync(this.rootDir, { recursive: true })
    this.confirmPermission = opts.confirmPermission
    this.inMemoryDb = opts.inMemoryDb ?? false
    this.profileId = normalizeProfileId(opts.profileId)

    this.cas = new CasStore(this.rootDir)
    this.permissions = new PermissionEngine(this.rootDir, this.profileId)
    this.audit = new AuditLogger(this.rootDir)
    this.packages = new PackageManager(this.rootDir, this.cas)
    this.toolchains = new ToolchainManager({
      rootDir: this.rootDir,
      allowSystemBootstrap: opts.allowSystemBootstrap ?? true,
    })
    this.ai = new AiProxy({
      rootDir: this.rootDir,
      profileId: this.profileId,
      secrets: opts.secrets ?? new MemorySecretStore(),
      cloudUrl: opts.cloudUrl,
      byokBaseUrl: opts.byokBaseUrl,
    })
    this.mcp = new LocalMcpServer()
  }

  getProfileId(): string {
    return this.profileId
  }

  async switchProfile(nextProfileId = 'guest'): Promise<{ profileId: string; changed: boolean }> {
    const next = normalizeProfileId(nextProfileId)
    if (next === this.profileId) {
      return { profileId: this.profileId, changed: false }
    }
    for (const db of this.syncDbs.values()) {
      await db.close()
    }
    this.syncDbs.clear()
    this.profileId = next
    this.permissions.setProfile(next)
    this.ai.setProfile(next)
    return { profileId: this.profileId, changed: true }
  }

  getSyncDb(appId: string): LocalSyncDb {
    const key = `${this.profileId}::${appId}`
    let db = this.syncDbs.get(key)
    if (!db) {
      db = new LocalSyncDb({
        appId,
        dataDir: this.inMemoryDb ? 'memory://' : getDefaultAppSyncDir(this.rootDir, appId, this.profileId),
      })
      this.syncDbs.set(key, db)
    }
    return db
  }

  async close(): Promise<void> {
    await this.mcp.stop()
    for (const db of this.syncDbs.values()) {
      await db.close()
    }
    this.syncDbs.clear()
  }

  async invokeLocalFn(
    appId: string,
    fnName: string,
    input: unknown,
    opts?: {
      traceId?: string
      onProgress?: (percent: number, message?: string) => void
      signal?: AbortSignal
      confirmPermission?: PermissionConfirmFn
    },
  ): Promise<unknown> {
    const start = Date.now()
    const traceId = opts?.traceId ?? randomUUID()
    const confirmFn = opts?.confirmPermission ?? this.confirmPermission
    const active = this.packages.getActivePackage(appId)
    const { manifest, installDir } = active

    const handlersPath = path.join(installDir, ...manifest.entryLocal.split('/'))
    if (!fs.existsSync(handlersPath)) {
      throw new OkayError(
        OkayErrorCode.NOT_FOUND,
        `Local handlers entry not found for "${appId}": ${manifest.entryLocal}`,
      )
    }

    const modUrl = `${pathToFileURL(handlersPath).href}?v=${encodeURIComponent(manifest.version)}&t=${Date.now()}`
    const mod = (await import(modUrl)) as Record<string, LocalHandlerDefinition>

    let fnDef: LocalHandlerDefinition | undefined = mod[fnName]
    if (!fnDef) {
      for (const exported of Object.values(mod)) {
        if (
          exported &&
          (typeof exported === 'object' || typeof exported === 'function') &&
          exported.__okayLocalMeta?.name === fnName
        ) {
          fnDef = exported
          break
        }
      }
    }

    if (!fnDef || typeof fnDef.handler !== 'function') {
      throw new OkayError(
        OkayErrorCode.NOT_FOUND,
        `Local function "${fnName}" not found in "${appId}"`,
      )
    }

    const declaredMeta = manifest.localFns.find((f) => f.name === fnName)
    const requiredPermissions: Permission[] = Array.from(
      new Set([
        ...(declaredMeta?.permissions ?? []),
        ...(fnDef.__okayLocalMeta?.permissions ?? []),
      ]),
    )

    try {
      for (const perm of requiredPermissions) {
        await this.permissions.checkPermission(appId, perm, manifest, confirmFn, `Invoke ${fnName}`)
      }

      const requirePerm = async (perm: Permission, reason: string) => {
        await this.permissions.checkPermission(appId, perm, manifest, confirmFn, reason)
      }

      const abortController = new AbortController()
      if (opts?.signal) {
        if (opts.signal.aborted) abortController.abort()
        else opts.signal.addEventListener('abort', () => abortController.abort(), { once: true })
      }

      const syncDb = this.getSyncDb(appId)
      const runtimeReq = {
        ...manifest.runtimes,
        ...(fnDef.__okayLocalMeta?.runtimes ?? {}),
      }

      const ctx: LocalFnContext = {
        appId,
        traceId,
        signal: abortController.signal,
        emitProgress: (percent, message) => {
          opts?.onProgress?.(percent, message)
        },
        fs: {
          resolvePath: (targetPath: string) => {
            return this.permissions.resolveWorkspacePath(appId, targetPath)
          },
          readText: async (targetPath: string) => {
            await requirePerm('fs:workspace', `Read file ${targetPath}`)
            const resolved = this.permissions.resolveWorkspacePath(appId, targetPath)
            return fs.readFileSync(resolved, 'utf8')
          },
          writeText: async (targetPath: string, content: string) => {
            await requirePerm('fs:workspace', `Write file ${targetPath}`)
            const resolved = this.permissions.resolveWorkspacePath(appId, targetPath)
            fs.mkdirSync(path.dirname(resolved), { recursive: true })
            fs.writeFileSync(resolved, content, 'utf8')
            return resolved
          },
          writeBytes: async (targetPath: string, data: Buffer | Uint8Array) => {
            await requirePerm('fs:workspace', `Write binary file ${targetPath}`)
            const resolved = this.permissions.resolveWorkspacePath(appId, targetPath)
            fs.mkdirSync(path.dirname(resolved), { recursive: true })
            fs.writeFileSync(resolved, data)
            return resolved
          },
          exists: async (targetPath: string) => {
            await requirePerm('fs:workspace', `Check file ${targetPath}`)
            const resolved = this.permissions.resolveWorkspacePath(appId, targetPath)
            return fs.existsSync(resolved)
          },
          listDir: async (targetPath = '.') => {
            await requirePerm('fs:workspace', `List directory ${targetPath}`)
            const resolved = this.permissions.resolveWorkspacePath(appId, targetPath)
            return fs.readdirSync(resolved)
          },
          toMediaUrl: (absOrRelPath: string) => {
            const resolved = this.permissions.resolveWorkspacePath(appId, absOrRelPath)
            const encoded = encodeURIComponent(resolved)
            return `okayapp-media://${appId}/file?path=${encoded}`
          },
        },
        tools: {
          ffmpeg: {
            run: async (args, ffmpegOpts) => {
              await requirePerm('tool:ffmpeg', `Run ffmpeg`)
              const workspaces = this.permissions.listGrants(appId).workspaces
              const cwd = ffmpegOpts?.cwd
                ? this.permissions.resolveWorkspacePath(appId, ffmpegOpts.cwd)
                : workspaces[0]
              return this.toolchains.runFfmpeg(
                args,
                {
                  ...ffmpegOpts,
                  cwd,
                  signal: abortController.signal,
                },
                runtimeReq.ffmpeg ?? 'system',
              )
            },
          },
          python: {
            ensureVenv: async (pyOpts) => {
              await requirePerm('tool:python', `Prepare isolated Python venv`)
              return this.toolchains.ensurePythonVenv(appId, {
                pythonVersion: pyOpts?.pythonVersion ?? runtimeReq.python,
                packages: pyOpts?.packages ?? runtimeReq.pythonPackages,
              })
            },
            run: async (script, args = [], pyOpts) => {
              await requirePerm('tool:python', `Execute Python script`)
              await this.toolchains.ensurePythonVenv(appId, {
                pythonVersion: runtimeReq.python,
                packages: runtimeReq.pythonPackages,
              })
              const workspaces = this.permissions.listGrants(appId).workspaces
              const cwd = pyOpts?.cwd
                ? this.permissions.resolveWorkspacePath(appId, pyOpts.cwd)
                : workspaces[0]
              const resolvedScript = script.filePath
                ? { filePath: this.permissions.resolveWorkspacePath(appId, script.filePath) }
                : { code: script.code }
              return this.toolchains.runPython(appId, resolvedScript, args, {
                ...pyOpts,
                cwd,
                signal: abortController.signal,
              })
            },
          },
        },
        ai: {
          chatStream: async (req, onChunk) => {
            await requirePerm('ai:chat', `Call AI model ${req.model}`)
            return this.ai.chatStream(req, onChunk ?? (() => {}), {
              signal: abortController.signal,
            })
          },
        },
        db: {
          upsert: async (table, id, data) => {
            await requirePerm('db:sync', `Write sync record ${table}/${id}`)
            return syncDb.upsert(table, id, data)
          },
          get: async (table, id) => {
            await requirePerm('db:sync', `Read sync record ${table}/${id}`)
            return syncDb.get(table, id)
          },
          list: async (table) => {
            await requirePerm('db:sync', `List sync table ${table}`)
            return syncDb.list(table)
          },
          remove: async (table, id) => {
            await requirePerm('db:sync', `Delete sync record ${table}/${id}`)
            return syncDb.remove(table, id)
          },
        },
      }

      const result = await fnDef.handler({ input, ctx })
      this.audit.record({
        traceId,
        appId,
        action: `localFn:${fnName}`,
        permission: requiredPermissions.join(','),
        ok: true,
        durationMs: Date.now() - start,
      })
      return result
    } catch (err) {
      this.audit.record({
        traceId,
        appId,
        action: `localFn:${fnName}`,
        permission: requiredPermissions.join(','),
        ok: false,
        durationMs: Date.now() - start,
        detail: {
          error: err instanceof Error ? err.message : String(err),
        },
      })
      throw err
    }
  }
}
