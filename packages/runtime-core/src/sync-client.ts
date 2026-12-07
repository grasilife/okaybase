import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import {
  SyncShapeResponseSchema,
  type SyncMutation,
  type SyncRecord,
} from '@okaybase/protocol'

export interface LocalSyncDbOptions {
  appId: string
  dataDir?: string // Omit or pass 'memory://' for ephemeral in-memory PGlite
}

export class LocalSyncDb {
  readonly appId: string
  private readonly db: PGlite
  private initialized = false

  constructor(opts: LocalSyncDbOptions) {
    this.appId = opts.appId
    if (opts.dataDir && opts.dataDir !== 'memory://') {
      fs.mkdirSync(opts.dataDir, { recursive: true })
      this.db = new PGlite(opts.dataDir)
    } else {
      this.db = new PGlite()
    }
  }

  async init(): Promise<void> {
    if (this.initialized) return
    await this.db.waitReady
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS sync_records (
        table_name TEXT NOT NULL,
        record_id TEXT NOT NULL,
        data JSONB NOT NULL,
        updated_at TEXT NOT NULL,
        deleted BOOLEAN NOT NULL DEFAULT FALSE,
        PRIMARY KEY (table_name, record_id)
      );
      CREATE TABLE IF NOT EXISTS _sync_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS _sync_mutations (
        seq SERIAL PRIMARY KEY,
        mutation_id TEXT NOT NULL UNIQUE,
        table_name TEXT NOT NULL,
        record_id TEXT NOT NULL,
        op TEXT NOT NULL,
        payload JSONB NOT NULL,
        created_at TEXT NOT NULL,
        synced BOOLEAN NOT NULL DEFAULT FALSE
      );
    `)
    this.initialized = true
  }

  async close(): Promise<void> {
    await this.db.close()
  }

  async upsert(
    tableName: string,
    recordId: string,
    data: Record<string, unknown>,
  ): Promise<SyncRecord> {
    await this.init()
    const now = new Date().toISOString()
    const mutationId = randomUUID()
    await this.db.query(
      `INSERT INTO sync_records (table_name, record_id, data, updated_at, deleted)
       VALUES ($1, $2, $3::jsonb, $4, FALSE)
       ON CONFLICT (table_name, record_id) DO UPDATE SET
         data = EXCLUDED.data,
         updated_at = EXCLUDED.updated_at,
         deleted = FALSE`,
      [tableName, recordId, JSON.stringify(data), now],
    )
    await this.db.query(
      `INSERT INTO _sync_mutations (mutation_id, table_name, record_id, op, payload, created_at, synced)
       VALUES ($1, $2, $3, 'upsert', $4::jsonb, $5, FALSE)`,
      [mutationId, tableName, recordId, JSON.stringify(data), now],
    )
    return { tableName, recordId, data, updatedAt: now, deleted: false }
  }

  async remove(tableName: string, recordId: string): Promise<void> {
    await this.init()
    const now = new Date().toISOString()
    const mutationId = randomUUID()
    await this.db.query(
      `INSERT INTO sync_records (table_name, record_id, data, updated_at, deleted)
       VALUES ($1, $2, '{}'::jsonb, $3, TRUE)
       ON CONFLICT (table_name, record_id) DO UPDATE SET
         updated_at = EXCLUDED.updated_at,
         deleted = TRUE`,
      [tableName, recordId, now],
    )
    await this.db.query(
      `INSERT INTO _sync_mutations (mutation_id, table_name, record_id, op, payload, created_at, synced)
       VALUES ($1, $2, $3, 'delete', '{}'::jsonb, $4, FALSE)`,
      [mutationId, tableName, recordId, now],
    )
  }

  async get(tableName: string, recordId: string): Promise<SyncRecord | null> {
    await this.init()
    const res = await this.db.query<{
      table_name: string
      record_id: string
      data: Record<string, unknown>
      updated_at: string
      deleted: boolean
    }>(
      `SELECT table_name, record_id, data, updated_at, deleted
       FROM sync_records
       WHERE table_name = $1 AND record_id = $2 AND deleted = FALSE`,
      [tableName, recordId],
    )
    const row = res.rows[0]
    if (!row) return null
    return {
      tableName: row.table_name,
      recordId: row.record_id,
      data: row.data,
      updatedAt: row.updated_at,
      deleted: row.deleted,
    }
  }

  async list(tableName: string): Promise<SyncRecord[]> {
    await this.init()
    const res = await this.db.query<{
      table_name: string
      record_id: string
      data: Record<string, unknown>
      updated_at: string
      deleted: boolean
    }>(
      `SELECT table_name, record_id, data, updated_at, deleted
       FROM sync_records
       WHERE table_name = $1 AND deleted = FALSE
       ORDER BY updated_at ASC, record_id ASC`,
      [tableName],
    )
    return res.rows.map((row) => ({
      tableName: row.table_name,
      recordId: row.record_id,
      data: row.data,
      updatedAt: row.updated_at,
      deleted: row.deleted,
    }))
  }

  async getPendingMutations(): Promise<SyncMutation[]> {
    await this.init()
    const res = await this.db.query<{
      mutation_id: string
      table_name: string
      record_id: string
      op: 'upsert' | 'delete'
      payload: Record<string, unknown>
      created_at: string
    }>(
      `SELECT mutation_id, table_name, record_id, op, payload, created_at
       FROM _sync_mutations
       WHERE synced = FALSE
       ORDER BY seq ASC`,
    )
    return res.rows.map((r) => ({
      mutationId: r.mutation_id,
      tableName: r.table_name,
      recordId: r.record_id,
      op: r.op,
      payload: r.payload,
      createdAt: r.created_at,
    }))
  }

  async getOffset(): Promise<number> {
    await this.init()
    const res = await this.db.query<{ value: string }>(
      `SELECT value FROM _sync_meta WHERE key = 'offset'`,
    )
    return res.rows[0] ? Number(res.rows[0].value) : 0
  }

  private async setOffset(offset: number): Promise<void> {
    await this.db.query(
      `INSERT INTO _sync_meta (key, value) VALUES ('offset', $1)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [String(offset)],
    )
  }

  async push(cloudUrl: string, token: string): Promise<{ pushed: number; offset: number }> {
    const pending = await this.getPendingMutations()
    if (pending.length === 0) {
      return { pushed: 0, offset: await this.getOffset() }
    }
    const resp = await fetch(
      `${cloudUrl.replace(/\/$/, '')}/api/sync/mutations/${encodeURIComponent(this.appId)}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mutations: pending }),
      },
    )
    if (!resp.ok) {
      throw new Error(`Sync push failed: HTTP ${resp.status} ${await resp.text()}`)
    }
    const body = (await resp.json()) as { applied: number; offset: number }
    const ids = pending.map((m) => m.mutationId)
    for (const id of ids) {
      await this.db.query(`UPDATE _sync_mutations SET synced = TRUE WHERE mutation_id = $1`, [id])
    }
    return { pushed: body.applied, offset: body.offset }
  }

  async pull(cloudUrl: string, token: string): Promise<{ applied: number; offset: number }> {
    const offset = await this.getOffset()
    const resp = await fetch(
      `${cloudUrl.replace(/\/$/, '')}/api/sync/shapes/${encodeURIComponent(this.appId)}?offset=${offset}`,
      {
        headers: { authorization: `Bearer ${token}` },
      },
    )
    if (!resp.ok) {
      throw new Error(`Sync pull failed: HTTP ${resp.status} ${await resp.text()}`)
    }
    const shape = SyncShapeResponseSchema.parse(await resp.json())
    for (const entry of shape.entries) {
      if (entry.op === 'delete') {
        await this.db.query(
          `INSERT INTO sync_records (table_name, record_id, data, updated_at, deleted)
           VALUES ($1, $2, '{}'::jsonb, $3, TRUE)
           ON CONFLICT (table_name, record_id) DO UPDATE SET
             updated_at = EXCLUDED.updated_at,
             deleted = TRUE`,
          [entry.tableName, entry.recordId, entry.updatedAt],
        )
      } else {
        await this.db.query(
          `INSERT INTO sync_records (table_name, record_id, data, updated_at, deleted)
           VALUES ($1, $2, $3::jsonb, $4, FALSE)
           ON CONFLICT (table_name, record_id) DO UPDATE SET
             data = EXCLUDED.data,
             updated_at = EXCLUDED.updated_at,
             deleted = FALSE`,
          [entry.tableName, entry.recordId, JSON.stringify(entry.payload), entry.updatedAt],
        )
      }
    }
    if (shape.offset > offset) {
      await this.setOffset(shape.offset)
    }
    return { applied: shape.entries.length, offset: shape.offset }
  }

  async sync(cloudUrl: string, token: string): Promise<{ pushed: number; pulled: number; offset: number }> {
    const pushRes = await this.push(cloudUrl, token)
    const pullRes = await this.pull(cloudUrl, token)
    return { pushed: pushRes.pushed, pulled: pullRes.applied, offset: pullRes.offset }
  }
}

export function normalizeProfileId(profileId?: string): string {
  const normalized = (profileId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 80)
  return normalized || 'guest'
}

export function getDefaultAppSyncDir(rootDir: string, appId: string, profileId = 'guest'): string {
  return path.join(rootDir, 'profiles', normalizeProfileId(profileId), 'apps', appId, 'sync-pg')
}

export function getDefaultAppWorkspaceDir(
  rootDir: string,
  appId: string,
  profileId = 'guest',
): string {
  return path.join(rootDir, 'profiles', normalizeProfileId(profileId), 'workspaces', appId)
}
