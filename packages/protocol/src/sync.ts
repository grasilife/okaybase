import { z } from 'zod'

export const SyncRecordSchema = z.object({
  tableName: z.string().min(1),
  recordId: z.string().min(1),
  data: z.record(z.unknown()),
  updatedAt: z.string(),
  deleted: z.boolean().default(false),
})
export type SyncRecord = z.infer<typeof SyncRecordSchema>

export const SyncMutationSchema = z.object({
  mutationId: z.string().min(1),
  tableName: z.string().min(1),
  recordId: z.string().min(1),
  op: z.enum(['upsert', 'delete']),
  payload: z.record(z.unknown()).default({}),
  createdAt: z.string(),
})
export type SyncMutation = z.infer<typeof SyncMutationSchema>

export const SyncMutationBatchSchema = z.object({
  mutations: z.array(SyncMutationSchema),
})
export type SyncMutationBatch = z.infer<typeof SyncMutationBatchSchema>

export const SyncLogEntrySchema = z.object({
  offset: z.number().int().nonnegative(),
  tableName: z.string().min(1),
  recordId: z.string().min(1),
  op: z.enum(['upsert', 'delete']),
  payload: z.record(z.unknown()),
  updatedAt: z.string(),
})
export type SyncLogEntry = z.infer<typeof SyncLogEntrySchema>

export const SyncShapeResponseSchema = z.object({
  offset: z.number().int().nonnegative(),
  entries: z.array(SyncLogEntrySchema),
})
export type SyncShapeResponse = z.infer<typeof SyncShapeResponseSchema>
