import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { OkayError, OkayErrorCode } from '@okaybase/protocol'
import { sha256Hex } from '@okaybase/protocol/crypto'

export interface ToolchainOptions {
  rootDir: string
  allowSystemBootstrap?: boolean
}

export interface RunCommandResult {
  exitCode: number
  stdout: string
  stderr: string
}

export interface FfmpegRunOptions {
  cwd?: string
  onProgress?: (percent: number, rawLine: string) => void
  durationSec?: number
  signal?: AbortSignal
}

export interface PythonRunOptions {
  cwd?: string
  env?: Record<string, string>
  timeoutMs?: number
  signal?: AbortSignal
}

export interface StorageBreakdown {
  runtimesBytes: number
  venvsBytes: number
  uvCacheBytes: number
}

function dirSize(dir: string): number {
  if (!fs.existsSync(dir)) return 0
  let total = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      total += dirSize(full)
    } else if (entry.isFile()) {
      total += fs.statSync(full).size
    }
  }
  return total
}

function whichBinary(name: string): string | null {
  const cmd = process.platform === 'win32' ? 'where' : 'which'
  const res = spawnSync(cmd, [name], { encoding: 'utf8' })
  if (res.status !== 0) return null
  const line = res.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean)
  return line && fs.existsSync(line) ? line : null
}

export class ToolchainManager {
  readonly runtimesDir: string
  readonly venvsDir: string
  readonly uvCacheDir: string
  private readonly allowSystemBootstrap: boolean

  constructor(opts: ToolchainOptions) {
    this.runtimesDir = path.join(opts.rootDir, 'runtimes')
    this.venvsDir = path.join(opts.rootDir, 'venvs')
    this.uvCacheDir = path.join(opts.rootDir, 'cas', 'uv-cache')
    this.allowSystemBootstrap = opts.allowSystemBootstrap ?? true
    fs.mkdirSync(this.runtimesDir, { recursive: true })
    fs.mkdirSync(this.venvsDir, { recursive: true })
    fs.mkdirSync(this.uvCacheDir, { recursive: true })
  }

  private getManagedBinPath(tool: 'ffmpeg' | 'uv', version: string): string {
    const ext = process.platform === 'win32' ? '.exe' : ''
    return path.join(this.runtimesDir, tool, version, `${tool}${ext}`)
  }

  /**
   * Ensures a managed binary exists (checking downloaded cache first, optional remote download
   * with SHA-256 verification, and finally system PATH bootstrap in dev mode).
   */
  async ensureTool(
    tool: 'ffmpeg' | 'uv',
    version = 'system',
    remote?: { url: string; sha256: string },
  ): Promise<string> {
    const targetPath = this.getManagedBinPath(tool, version)
    if (fs.existsSync(targetPath)) {
      return targetPath
    }

    if (remote) {
      const resp = await fetch(remote.url)
      if (!resp.ok) {
        throw new OkayError(
          OkayErrorCode.RUNTIME_UNAVAILABLE,
          `Failed to download ${tool}@${version}: HTTP ${resp.status}`,
        )
      }
      const buf = Buffer.from(await resp.arrayBuffer())
      const actual = sha256Hex(buf)
      if (actual !== remote.sha256) {
        throw new OkayError(
          OkayErrorCode.BLOB_HASH_MISMATCH,
          `Checksum mismatch for ${tool}@${version}`,
        )
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true })
      fs.writeFileSync(targetPath, buf)
      if (process.platform !== 'win32') fs.chmodSync(targetPath, 0o755)
      return targetPath
    }

    if (this.allowSystemBootstrap) {
      const found = whichBinary(tool)
      if (found) {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true })
        // Record metadata linking managed slot to verified local binary without copying huge FFmpeg dylib trees
        const ptrPath = path.join(path.dirname(targetPath), 'system-ref.json')
        fs.writeFileSync(
          ptrPath,
          JSON.stringify({ tool, version, binaryPath: found, linkedAt: new Date().toISOString() }),
        )
        return found
      }
    }

    throw new OkayError(
      OkayErrorCode.RUNTIME_UNAVAILABLE,
      `Managed runtime "${tool}@${version}" is not installed and no system fallback was found`,
    )
  }

  resolveToolSync(tool: 'ffmpeg' | 'uv', version = 'system'): string | null {
    const targetPath = this.getManagedBinPath(tool, version)
    if (fs.existsSync(targetPath)) return targetPath
    const ptrPath = path.join(path.dirname(targetPath), 'system-ref.json')
    if (fs.existsSync(ptrPath)) {
      try {
        const ref = JSON.parse(fs.readFileSync(ptrPath, 'utf8')) as { binaryPath?: string }
        if (ref.binaryPath && fs.existsSync(ref.binaryPath)) return ref.binaryPath
      } catch {
        // ignore
      }
    }
    if (this.allowSystemBootstrap) {
      return whichBinary(tool)
    }
    return null
  }

  async ensureFfmpeg(version = 'system', remote?: { url: string; sha256: string }): Promise<string> {
    const existing = this.resolveToolSync('ffmpeg', version)
    if (existing) return existing
    return this.ensureTool('ffmpeg', version, remote)
  }

  async ensureUv(version = 'system', remote?: { url: string; sha256: string }): Promise<string> {
    const existing = this.resolveToolSync('uv', version)
    if (existing) return existing
    return this.ensureTool('uv', version, remote)
  }

  async runFfmpeg(
    args: string[],
    opts: FfmpegRunOptions = {},
    version = 'system',
  ): Promise<RunCommandResult> {
    const bin = await this.ensureFfmpeg(version)
    return new Promise<RunCommandResult>((resolve, reject) => {
      const child = spawn(bin, ['-y', ...args], {
        cwd: opts.cwd,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      let stdout = ''
      let stderr = ''

      const onAbort = () => {
        child.kill('SIGTERM')
        reject(new OkayError(OkayErrorCode.ABORTED, 'FFmpeg execution aborted'))
      }
      if (opts.signal) {
        if (opts.signal.aborted) {
          onAbort()
          return
        }
        opts.signal.addEventListener('abort', onAbort, { once: true })
      }

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8')
      })

      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8')
        stderr += text
        if (opts.onProgress) {
          const match = text.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/)
          if (match) {
            const secs =
              Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
            const pct =
              opts.durationSec && opts.durationSec > 0
                ? Math.min(100, Math.round((secs / opts.durationSec) * 100))
                : 50
            opts.onProgress(pct, text.trim())
          }
        }
      })

      child.on('error', (err) => {
        opts.signal?.removeEventListener('abort', onAbort)
        reject(
          new OkayError(OkayErrorCode.EXECUTION_FAILED, `FFmpeg failed to spawn: ${err.message}`),
        )
      })

      child.on('close', (code) => {
        opts.signal?.removeEventListener('abort', onAbort)
        if (code !== 0) {
          reject(
            new OkayError(OkayErrorCode.EXECUTION_FAILED, `FFmpeg exited with code ${code}`, {
              details: { exitCode: code, stderr: stderr.slice(-1500) },
            }),
          )
          return
        }
        opts.onProgress?.(100, 'completed')
        resolve({ exitCode: 0, stdout, stderr })
      })
    })
  }

  getVenvDir(appId: string): string {
    return path.join(this.venvsDir, appId)
  }

  getVenvPythonPath(appId: string): string {
    const venvDir = this.getVenvDir(appId)
    return process.platform === 'win32'
      ? path.join(venvDir, 'Scripts', 'python.exe')
      : path.join(venvDir, 'bin', 'python')
  }

  async ensurePythonVenv(
    appId: string,
    opts?: { pythonVersion?: string; packages?: string[] },
  ): Promise<{ venvDir: string; pythonPath: string }> {
    const uvBin = await this.ensureUv()
    const venvDir = this.getVenvDir(appId)
    const pythonPath = this.getVenvPythonPath(appId)

    if (!fs.existsSync(pythonPath)) {
      const args = ['venv', venvDir, '--clear']
      if (opts?.pythonVersion && opts.pythonVersion !== 'system') {
        args.push('--python', opts.pythonVersion)
      }
      const created = await this.spawnAsync(uvBin, args, {
        env: {
          ...process.env,
          UV_CACHE_DIR: this.uvCacheDir,
        },
      })
      if (created.exitCode !== 0 && opts?.pythonVersion && opts.pythonVersion !== 'system') {
        // Fallback to local python without network fetch if offline pinned minor unavailable
        const fallback = await this.spawnAsync(uvBin, ['venv', venvDir, '--clear'], {
          env: { ...process.env, UV_CACHE_DIR: this.uvCacheDir },
        })
        if (fallback.exitCode !== 0) {
          throw new OkayError(
            OkayErrorCode.RUNTIME_UNAVAILABLE,
            `Failed to create Python venv for ${appId}: ${fallback.stderr}`,
          )
        }
      } else if (created.exitCode !== 0) {
        throw new OkayError(
          OkayErrorCode.RUNTIME_UNAVAILABLE,
          `Failed to create Python venv for ${appId}: ${created.stderr}`,
        )
      }
    }

    if (opts?.packages && opts.packages.length > 0) {
      const installRes = await this.spawnAsync(
        uvBin,
        ['pip', 'install', '--python', pythonPath, ...opts.packages],
        {
          env: {
            ...process.env,
            UV_CACHE_DIR: this.uvCacheDir,
          },
        },
      )
      if (installRes.exitCode !== 0) {
        throw new OkayError(
          OkayErrorCode.RUNTIME_UNAVAILABLE,
          `Failed to install python packages (${opts.packages.join(', ')}): ${installRes.stderr}`,
        )
      }
    }

    return { venvDir, pythonPath }
  }

  async runPython(
    appId: string,
    script: { code?: string; filePath?: string },
    args: string[] = [],
    opts: PythonRunOptions = {},
  ): Promise<RunCommandResult> {
    const { pythonPath } = await this.ensurePythonVenv(appId)
    const pyArgs: string[] = []
    if (script.code !== undefined) {
      pyArgs.push('-c', script.code)
    } else if (script.filePath) {
      pyArgs.push(script.filePath)
    } else {
      throw new OkayError(OkayErrorCode.EXECUTION_FAILED, 'Python script code or filePath required')
    }
    pyArgs.push(...args)

    return this.spawnAsync(pythonPath, pyArgs, {
      cwd: opts.cwd,
      timeoutMs: opts.timeoutMs ?? 60_000,
      signal: opts.signal,
      env: {
        ...process.env,
        PYTHONNOUSERSITE: '1',
        PYTHONDONTWRITEBYTECODE: '1',
        UV_CACHE_DIR: this.uvCacheDir,
        ...(opts.env ?? {}),
      },
    })
  }

  private spawnAsync(
    bin: string,
    args: string[],
    opts: {
      cwd?: string
      env?: NodeJS.ProcessEnv
      timeoutMs?: number
      signal?: AbortSignal
    } = {},
  ): Promise<RunCommandResult> {
    return new Promise((resolve, reject) => {
      const child = spawn(bin, args, {
        cwd: opts.cwd,
        env: opts.env,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      let stdout = ''
      let stderr = ''
      let timer: NodeJS.Timeout | undefined

      const cleanup = () => {
        if (timer) clearTimeout(timer)
        opts.signal?.removeEventListener('abort', onAbort)
      }

      const onAbort = () => {
        child.kill('SIGTERM')
        cleanup()
        reject(new OkayError(OkayErrorCode.ABORTED, `Process ${path.basename(bin)} aborted`))
      }

      if (opts.signal) {
        if (opts.signal.aborted) {
          onAbort()
          return
        }
        opts.signal.addEventListener('abort', onAbort, { once: true })
      }

      if (opts.timeoutMs) {
        timer = setTimeout(() => {
          child.kill('SIGTERM')
          cleanup()
          reject(
            new OkayError(
              OkayErrorCode.EXECUTION_FAILED,
              `Process ${path.basename(bin)} timed out after ${opts.timeoutMs}ms`,
            ),
          )
        }, opts.timeoutMs)
      }

      child.stdout.on('data', (d: Buffer) => {
        stdout += d.toString('utf8')
      })
      child.stderr.on('data', (d: Buffer) => {
        stderr += d.toString('utf8')
      })
      child.on('error', (err) => {
        cleanup()
        reject(new OkayError(OkayErrorCode.EXECUTION_FAILED, err.message))
      })
      child.on('close', (code) => {
        cleanup()
        resolve({ exitCode: code ?? 1, stdout, stderr })
      })
    })
  }

  listRuntimes(): Array<{ tool: string; version: string; resolvedPath: string | null }> {
    const out: Array<{ tool: string; version: string; resolvedPath: string | null }> = []
    for (const tool of ['ffmpeg', 'uv'] as const) {
      const toolDir = path.join(this.runtimesDir, tool)
      if (fs.existsSync(toolDir)) {
        for (const ver of fs.readdirSync(toolDir)) {
          out.push({ tool, version: ver, resolvedPath: this.resolveToolSync(tool, ver) })
        }
      } else {
        const sys = this.resolveToolSync(tool, 'system')
        if (sys) out.push({ tool, version: 'system', resolvedPath: sys })
      }
    }
    return out
  }

  getStorageStats(): StorageBreakdown {
    return {
      runtimesBytes: dirSize(this.runtimesDir),
      venvsBytes: dirSize(this.venvsDir),
      uvCacheBytes: dirSize(this.uvCacheDir),
    }
  }

  pruneUnusedVenvs(activeAppIds: Set<string>): string[] {
    const removed: string[] = []
    if (!fs.existsSync(this.venvsDir)) return removed
    for (const appId of fs.readdirSync(this.venvsDir)) {
      if (!activeAppIds.has(appId)) {
        fs.rmSync(path.join(this.venvsDir, appId), { recursive: true, force: true })
        removed.push(appId)
      }
    }
    return removed
  }
}
