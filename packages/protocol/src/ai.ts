import { z } from 'zod'

export const AiMessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant']),
  content: z.string(),
})
export type AiMessage = z.infer<typeof AiMessageSchema>

export const AiChatRequestSchema = z.object({
  model: z.string().min(1).default('okay/demo-llm'),
  messages: z.array(AiMessageSchema).min(1),
  stream: z.boolean().default(true),
  maxTokens: z.number().int().positive().max(32768).default(1024),
  temperature: z.number().min(0).max(2).default(0.7),
  provider: z.enum(['platform', 'byok']).optional(),
})
export type AiChatRequest = z.infer<typeof AiChatRequestSchema>

export const AiUsageSchema = z.object({
  promptTokens: z.number().int().nonnegative(),
  completionTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  creditsCharged: z.number().nonnegative(),
})
export type AiUsage = z.infer<typeof AiUsageSchema>

export const AiBudgetConfigSchema = z.object({
  maxCreditsPerTask: z.number().positive().default(50),
  maxCreditsPerDay: z.number().positive().default(500),
})
export type AiBudgetConfig = z.infer<typeof AiBudgetConfigSchema>
