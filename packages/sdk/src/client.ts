import type {
  AppCategory,
  AppManifest,
  Permission,
  RuntimeRequirements,
  SyncRecord,
} from '@okaybase/protocol'
import { getHostBridge, isDesktopHost } from './local-fn.js'

export interface OkaybaseAppConfig {
  appId: string
  name: string
  version: string
  description?: string
  tagline?: string
  category?: AppCategory
  accentColor?: string
  features?: string[]
  screenshots?: string[]
  releaseNotes?: string
  homepageUrl?: string
  author?: string
  permissions?: Permission[]
  runtimes?: RuntimeRequirements
}

export function defineOkayApp(config: OkaybaseAppConfig): OkaybaseAppConfig {
  return config
}

export function getDesktopDeepLink(appId: string, route = '/'): string {
  const cleanRoute = route.startsWith('/') ? route : `/${route}`
  return `okaybase://open/${encodeURIComponent(appId)}?route=${encodeURIComponent(cleanRoute)}`
}

export function openInDesktop(appId: string, route = '/'): void {
  const link = getDesktopDeepLink(appId, route)
  if (typeof window !== 'undefined') {
    window.location.href = link
  }
}

export interface WebSyncClient {
  list(table: string): Promise<SyncRecord[]>
  upsert(table: string, id: string, data: Record<string, unknown>): Promise<void>
  remove(table: string, id: string): Promise<void>
}

export function createSyncClient(opts: {
  appId: string
  cloudUrl: string
  getToken: () => string | null
}): WebSyncClient {
  let offset = 0
  const localCache = new Map<string, Map<string, SyncRecord>>()

  const getTable = (table: string) => {
    let m = localCache.get(table)
    if (!m) {
      m = new Map()
      localCache.set(table, m)
    }
    return m
  }

  const pull = async () => {
    const token = opts.getToken()
    if (!token) return
    const resp = await fetch(
      `${opts.cloudUrl.replace(/\/$/, '')}/api/sync/shapes/${encodeURIComponent(opts.appId)}?offset=${offset}`,
      {
        headers: { authorization: `Bearer ${token}` },
        credentials: 'include',
      },
    )
    if (!resp.ok) return
    const data = (await resp.json()) as {
      offset: number
      entries: Array<{
        tableName: string
        recordId: string
        op: 'upsert' | 'delete'
        payload: Record<string, unknown>
        updatedAt: string
      }>
    }
    for (const entry of data.entries) {
      const tbl = getTable(entry.tableName)
      if (entry.op === 'delete') {
        tbl.delete(entry.recordId)
      } else {
        tbl.set(entry.recordId, {
          tableName: entry.tableName,
          recordId: entry.recordId,
          data: entry.payload,
          updatedAt: entry.updatedAt,
          deleted: false,
        })
      }
    }
    offset = data.offset
  }

  return {
    async list(table) {
      const bridge = getHostBridge()
      if (isDesktopHost() && bridge?.sync) {
        await bridge.sync.pull().catch(() => {})
        return (await bridge.sync.list(table)) as SyncRecord[]
      }
      await pull()
      return Array.from(getTable(table).values())
    },
    async upsert(table, id, data) {
      const bridge = getHostBridge()
      if (isDesktopHost() && bridge?.sync) {
        await bridge.sync.upsert(table, id, data)
        await bridge.sync.push().catch(() => {})
        return
      }
      const token = opts.getToken()
      const now = new Date().toISOString()
      getTable(table).set(id, {
        tableName: table,
        recordId: id,
        data,
        updatedAt: now,
        deleted: false,
      })
      if (!token) return
      await fetch(
        `${opts.cloudUrl.replace(/\/$/, '')}/api/sync/mutations/${encodeURIComponent(opts.appId)}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            mutations: [
              {
                mutationId: crypto.randomUUID(),
                tableName: table,
                recordId: id,
                op: 'upsert',
                payload: data,
                createdAt: now,
              },
            ],
          }),
        },
      )
    },
    async remove(table, id) {
      const bridge = getHostBridge()
      if (isDesktopHost() && bridge?.sync) {
        await bridge.sync.remove(table, id)
        await bridge.sync.push().catch(() => {})
        return
      }
      const token = opts.getToken()
      const now = new Date().toISOString()
      getTable(table).delete(id)
      if (!token) return
      await fetch(
        `${opts.cloudUrl.replace(/\/$/, '')}/api/sync/mutations/${encodeURIComponent(opts.appId)}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            mutations: [
              {
                mutationId: crypto.randomUUID(),
                tableName: table,
                recordId: id,
                op: 'delete',
                payload: {},
                createdAt: now,
              },
            ],
          }),
        },
      )
    },
  }
}

export type { AppManifest }
