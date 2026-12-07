import { randomUUID } from 'node:crypto'
import {
  OkayError,
  SignedEnvelopeSchema,
  type AiChatRequest,
  type Permission,
  type RevocationList,
  type SignedEnvelope,
  type SignedPackagePayload,
} from '@okaybase/protocol'
import { OkayRuntime, type RegistryClient, type SecretStore } from '@okaybase/runtime-core'

interface ParentPortLike {
  on(event: 'message', cb: (ev: { data: unknown }) => void): void
  postMessage(msg: unknown): void
}

const parentPort = (process as unknown as { parentPort?: ParentPortLike }).parentPort
if (!parentPort) {
  throw new Error('runtime-worker must run inside Electron utilityProcess')
}

const pendingHostCalls = new Map<
  string,
  { resolve: (val: unknown) => void; reject: (err: Error) => void }
>()

function callHost(method: string, params: Record<string, unknown>): Promise<unknown> {
  const id = randomUUID()
  return new Promise((resolve, reject) => {
    pendingHostCalls.set(id, { resolve, reject })
    parentPort!.postMessage({ kind: 'host-req', id, method, params })
  })
}

const ipcSecretStore: SecretStore = {
  async get(key) {
    return (await callHost('secret:get', { key })) as string | null
  },
  async set(key, value) {
    await callHost('secret:set', { key, value })
  },
  async delete(key) {
    await callHost('secret:delete', { key })
  },
}

const rootDir = process.env.OKAYBASE_ROOT_DIR
if (!rootDir) {
  throw new Error('OKAYBASE_ROOT_DIR is required for runtime-worker')
}

const cloudUrl = process.env.OKAYBASE_CLOUD_URL ?? 'http://127.0.0.1:4100'
const inMemoryDb = process.env.OKAYBASE_IN_MEMORY_DB === '1'
const initialProfileId = process.env.OKAYBASE_PROFILE_ID ?? 'guest'

const runtime = new OkayRuntime({
  rootDir,
  profileId: initialProfileId,
  cloudUrl,
  inMemoryDb,
  secrets: ipcSecretStore,
  confirmPermission: async (req) => {
    return Boolean(await callHost('permission:confirm', req))
  },
})

function makeRegistryClient(baseUrl: string): RegistryClient {
  const base = baseUrl.replace(/\/$/, '')
  return {
    async getPublicKey() {
      const r = await fetch(`${base}/api/registry/public-key`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return (await r.json()) as { keyId: string; publicKeyPem: string }
    },
    async getCrl() {
      const r = await fetch(`${base}/api/registry/crl`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return SignedEnvelopeSchema.parse(await r.json()) as SignedEnvelope<RevocationList>
    },
    async getLatestRelease(appId) {
      const r = await fetch(`${base}/api/registry/apps/${encodeURIComponent(appId)}/latest`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return SignedEnvelopeSchema.parse(await r.json()) as SignedEnvelope<SignedPackagePayload>
    },
    async downloadBlob(sha256) {
      const r = await fetch(`${base}/api/registry/blobs/${sha256}`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return Buffer.from(await r.arrayBuffer())
    },
  }
}

async function handleRpc(id: string, method: string, params: Record<string, unknown>): Promise<unknown> {
  switch (method) {
    case 'ping':
      return { ok: true, rootDir: runtime.rootDir, profileId: runtime.getProfileId(), pid: process.pid }

    case 'profile.get':
      return { profileId: runtime.getProfileId() }

    case 'profile.switch':
      return runtime.switchProfile(params.profileId ? String(params.profileId) : 'guest')

    case 'packages.listInstalled':
      return runtime.packages.listInstalled()

    case 'packages.getActive':
      return runtime.packages.getActivePackage(String(params.appId))

    case 'packages.installFromLocalDir':
      return runtime.packages.installFromLocalDir(String(params.pkgDir), 'local-dev')

    case 'packages.installFromRegistry': {
      const url = String(params.cloudUrl ?? cloudUrl)
      return runtime.packages.installFromRegistry(String(params.appId), makeRegistryClient(url))
    }

    case 'packages.rollback':
      return runtime.packages.rollback(
        String(params.appId),
        params.version ? String(params.version) : undefined,
      )

    case 'packages.uninstall':
      runtime.packages.uninstall(String(params.appId))
      return { ok: true }

    case 'permissions.listAll':
      return runtime.permissions.listAllGrants()

    case 'permissions.list':
      return runtime.permissions.listGrants(String(params.appId))

    case 'permissions.grantWorkspace':
      return {
        workspace: runtime.permissions.grantWorkspace(
          String(params.appId),
          String(params.dirPath),
        ),
      }

    case 'permissions.grantPermission':
      runtime.permissions.grantPermission(
        String(params.appId),
        params.permission as Permission,
      )
      return { ok: true }

    case 'permissions.revokePermission':
      runtime.permissions.revokePermission(
        String(params.appId),
        params.permission as Permission,
      )
      return { ok: true }

    case 'permissions.resolveWorkspacePath':
      return {
        resolvedPath: runtime.permissions.resolveWorkspacePath(
          String(params.appId),
          String(params.targetPath),
        ),
      }

    case 'audit.query':
      return runtime.audit.query({
        appId: params.appId ? String(params.appId) : undefined,
        limit: typeof params.limit === 'number' ? params.limit : 100,
      })

    case 'cas.stats':
      return {
        cas: runtime.cas.stats(),
        toolchains: runtime.toolchains.getStorageStats(),
        runtimes: runtime.toolchains.listRuntimes(),
      }

    case 'cas.gc': {
      const keep = runtime.packages.collectReferencedHashes()
      const casRes = runtime.cas.gc(keep)
      const activeIds = new Set(runtime.packages.listInstalled().map((a) => a.appId))
      const removedVenvs = runtime.toolchains.pruneUnusedVenvs(activeIds)
      return { ...casRes, removedVenvs }
    }

    case 'ai.setPlatformToken':
      await runtime.ai.setPlatformToken(String(params.token))
      return { ok: true }

    case 'ai.clearPlatformToken':
      await runtime.ai.clearPlatformToken()
      return { ok: true }

    case 'ai.getState':
      return {
        hasPlatformToken: Boolean(await runtime.ai.getPlatformToken()),
        hasByokOpenAi: await runtime.ai.hasByokKey('openai'),
        budget: runtime.ai.getBudget(),
        spendToday: runtime.ai.getSpendToday(),
      }

    case 'ai.setByokKey':
      if (params.apiKey) {
        await runtime.ai.setByokKey(String(params.provider ?? 'openai'), String(params.apiKey))
      } else {
        await runtime.ai.deleteByokKey(String(params.provider ?? 'openai'))
      }
      return { ok: true }

    case 'ai.setBudget':
      return runtime.ai.setBudget(params as { maxCreditsPerTask?: number; maxCreditsPerDay?: number })

    case 'ai.chatStream':
      return runtime.ai.chatStream(params.req as AiChatRequest, (chunk) => {
        parentPort!.postMessage({
          kind: 'event',
          id,
          eventType: 'aiChunk',
          payload: chunk,
        })
      })

    case 'sync.upsert':
      return runtime
        .getSyncDb(String(params.appId))
        .upsert(
          String(params.table),
          String(params.recordId),
          (params.data ?? {}) as Record<string, unknown>,
        )

    case 'sync.list':
      return runtime.getSyncDb(String(params.appId)).list(String(params.table))

    case 'sync.remove':
      await runtime
        .getSyncDb(String(params.appId))
        .remove(String(params.table), String(params.recordId))
      return { ok: true }

    case 'sync.push': {
      const token = (await runtime.ai.getPlatformToken()) ?? ''
      return runtime.getSyncDb(String(params.appId)).push(String(params.cloudUrl ?? cloudUrl), token)
    }

    case 'sync.pull': {
      const token = (await runtime.ai.getPlatformToken()) ?? ''
      return runtime.getSyncDb(String(params.appId)).pull(String(params.cloudUrl ?? cloudUrl), token)
    }

    case 'localFn.invoke':
      return runtime.invokeLocalFn(
        String(params.appId),
        String(params.fnName),
        params.input,
        {
          onProgress: (percent, message) => {
            parentPort!.postMessage({
              kind: 'event',
              id,
              eventType: 'progress',
              payload: { percent, message },
            })
          },
        },
      )

    case 'mcp.start': {
      const port = await runtime.mcp.start(0)
      return { url: runtime.mcp.getUrl(), port, token: runtime.mcp.token }
    }

    case 'shutdown':
      await runtime.close()
      return { ok: true }

    default:
      throw new Error(`Unknown worker method: ${method}`)
  }
}

parentPort.on('message', async (ev) => {
  const msg = ev.data as
    | { kind: 'req'; id: string; method: string; params?: Record<string, unknown> }
    | { kind: 'host-res'; id: string; ok: boolean; result?: unknown; error?: string }

  if (!msg || typeof msg !== 'object') return

  if ((msg as { kind?: string }).kind === 'exit') {
    process.exit(0)
  }

  if (msg.kind === 'host-res') {
    const pending = pendingHostCalls.get(msg.id)
    if (!pending) return
    pendingHostCalls.delete(msg.id)
    if (msg.ok) pending.resolve(msg.result)
    else pending.reject(new Error(msg.error ?? 'Host call failed'))
    return
  }

  if (msg.kind === 'req') {
    try {
      const result = await handleRpc(msg.id, msg.method, msg.params ?? {})
      parentPort!.postMessage({ kind: 'res', id: msg.id, ok: true, result })
    } catch (err) {
      const serialized =
        err instanceof OkayError
          ? err.toJSON()
          : {
              name: 'Error',
              code: 'EXECUTION_FAILED',
              message: err instanceof Error ? err.message : String(err),
            }
      parentPort!.postMessage({ kind: 'res', id: msg.id, ok: false, error: serialized })
    }
  }
})

parentPort.postMessage({ kind: 'ready' })
