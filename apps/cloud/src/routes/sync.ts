import { randomUUID } from 'node:crypto'
import { and, asc, eq, gt } from 'drizzle-orm'
import { Hono } from 'hono'
import { SyncMutationBatchSchema } from '@okaybase/protocol'
import type { CloudDb } from '../db/index.js'
import { syncAppliedMutations, syncLog, syncRecords } from '../db/schema.js'
import { resolveAuthFromRequest } from './auth.js'

export function createSyncRouter(db: CloudDb, jwtSecret: string) {
  const app = new Hono()

  app.get('/api/sync/shapes/:appId', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)

    const appId = c.req.param('appId')
    const offsetParam = Number(c.req.query('offset') ?? '0')
    const sinceOffset = Number.isFinite(offsetParam) ? offsetParam : 0

    const rows = await db
      .select()
      .from(syncLog)
      .where(
        and(
          eq(syncLog.userId, auth.userId),
          eq(syncLog.appId, appId),
          gt(syncLog.offset, sinceOffset),
        ),
      )
      .orderBy(asc(syncLog.offset))

    const maxOffset = rows.reduce((acc, r) => Math.max(acc, r.offset), sinceOffset)

    return c.json({
      offset: maxOffset,
      entries: rows.map((r) => ({
        offset: r.offset,
        tableName: r.tableName,
        recordId: r.recordId,
        op: r.op as 'upsert' | 'delete',
        payload: r.payload,
        updatedAt: r.updatedAt,
      })),
    })
  })

  app.post('/api/sync/mutations/:appId', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)

    const appId = c.req.param('appId')
    const { mutations } = SyncMutationBatchSchema.parse(await c.req.json())

    let applied = 0
    let latestOffset = 0

    for (const mut of mutations) {
      const seen = await db
        .select()
        .from(syncAppliedMutations)
        .where(
          and(
            eq(syncAppliedMutations.userId, auth.userId),
            eq(syncAppliedMutations.mutationId, mut.mutationId),
          ),
        )
        .limit(1)
      if (seen[0]) continue

      await db.insert(syncAppliedMutations).values({
        id: `${auth.userId}:${mut.mutationId}`,
        mutationId: mut.mutationId,
        userId: auth.userId,
        appId,
      })

      const now = new Date().toISOString()
      const recId = `${auth.userId}:${appId}:${mut.tableName}:${mut.recordId}`
      if (mut.op === 'delete') {
        await db
          .insert(syncRecords)
          .values({
            id: recId,
            userId: auth.userId,
            appId,
            tableName: mut.tableName,
            recordId: mut.recordId,
            data: {},
            deleted: true,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [syncRecords.userId, syncRecords.appId, syncRecords.tableName, syncRecords.recordId],
            set: { deleted: true, updatedAt: now },
          })
      } else {
        await db
          .insert(syncRecords)
          .values({
            id: recId,
            userId: auth.userId,
            appId,
            tableName: mut.tableName,
            recordId: mut.recordId,
            data: mut.payload,
            deleted: false,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [syncRecords.userId, syncRecords.appId, syncRecords.tableName, syncRecords.recordId],
            set: { data: mut.payload, deleted: false, updatedAt: now },
          })
      }

      const inserted = await db
        .insert(syncLog)
        .values({
          userId: auth.userId,
          appId,
          tableName: mut.tableName,
          recordId: mut.recordId,
          op: mut.op,
          payload: mut.payload,
          updatedAt: now,
        })
        .returning()

      if (inserted[0]) {
        latestOffset = Math.max(latestOffset, inserted[0].offset)
      }
      applied++
    }

    return c.json({ applied, offset: latestOffset, ref: randomUUID() })
  })

  return app
}
