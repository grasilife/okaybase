import { z } from 'zod'
import { PermissionSchema, RuntimeReqSchema, WebFallbackSchema } from './manifest.js'

export const LocalFnMetaSchema = z.object({
  name: z.string().min(1),
  permissions: z.array(PermissionSchema).default([]),
  runtimes: RuntimeReqSchema.optional(),
  webFallback: WebFallbackSchema.default('desktop-required'),
})
export type LocalFnMeta = z.infer<typeof LocalFnMetaSchema>

export const RpcRequestSchema = z.object({
  id: z.string().min(1),
  appId: z.string().min(1),
  fnName: z.string().min(1),
  input: z.unknown(),
  traceId: z.string().optional(),
})
export type RpcRequest = z.infer<typeof RpcRequestSchema>

export const RpcStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('progress'),
    id: z.string(),
    percent: z.number().min(0).max(100),
    message: z.string().optional(),
  }),
  z.object({
    type: z.literal('chunk'),
    id: z.string(),
    data: z.unknown(),
  }),
  z.object({
    type: z.literal('done'),
    id: z.string(),
    result: z.unknown(),
  }),
  z.object({
    type: z.literal('error'),
    id: z.string(),
    error: z.object({
      code: z.string(),
      message: z.string(),
      retryable: z.boolean().optional(),
      details: z.record(z.unknown()).optional(),
    }),
  }),
])
export type RpcStreamEvent = z.infer<typeof RpcStreamEventSchema>

export const RpcResponseSchema = z.object({
  id: z.string(),
  ok: z.boolean(),
  result: z.unknown().optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      retryable: z.boolean().optional(),
      details: z.record(z.unknown()).optional(),
    })
    .optional(),
})
export type RpcResponse = z.infer<typeof RpcResponseSchema>
