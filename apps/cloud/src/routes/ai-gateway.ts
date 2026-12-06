import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import type { CloudDb } from '../db/index.js'
import {
  creditAccounts,
  creditLedger,
  creditReservations,
  usageEvents,
} from '../db/schema.js'
import { resolveAuthFromRequest } from './auth.js'

const GatewayChatSchema = z.object({
  model: z.string().min(1).default('okay/demo-llm'),
  messages: z
    .array(
      z.object({
        role: z.enum(['system', 'user', 'assistant']),
        content: z.string(),
      }),
    )
    .min(1),
  stream: z.boolean().default(true),
  max_tokens: z.number().int().positive().max(32768).default(512),
  temperature: z.number().min(0).max(2).default(0.7),
})

export interface AiGatewayConfig {
  openaiApiKey?: string
  openaiBaseUrl?: string
}

export function createAiGatewayRouter(
  db: CloudDb,
  jwtSecret: string,
  config: AiGatewayConfig = {},
) {
  const app = new Hono()

  app.post('/api/ai/v1/chat/completions', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)

    const body = GatewayChatSchema.parse(await c.req.json())

    // 1. Check balance & reserve pre-hold credits to prevent overdraft
    const accRows = await db
      .select()
      .from(creditAccounts)
      .where(eq(creditAccounts.userId, auth.userId))
      .limit(1)
    const acc = accRows[0]
    const available = acc ? acc.balance - acc.reserved : 0
    const reserveAmount = Math.max(2, Math.ceil(body.max_tokens / 500) * 2)

    if (!acc || available < reserveAmount) {
      return c.json(
        {
          error: 'Insufficient credits',
          available,
          requiredReserve: reserveAmount,
        },
        402,
      )
    }

    const reservationId = `res_${randomUUID()}`
    await db
      .update(creditAccounts)
      .set({ reserved: acc.reserved + reserveAmount, updatedAt: new Date() })
      .where(eq(creditAccounts.userId, auth.userId))
    await db.insert(creditReservations).values({
      id: reservationId,
      userId: auth.userId,
      amount: reserveAmount,
      status: 'active',
    })

    const settleCredits = async (promptTokens: number, completionTokens: number) => {
      const totalTokens = promptTokens + completionTokens
      const creditsCharged = Math.max(1, Math.ceil(totalTokens / 100))

      const latestAccRows = await db
        .select()
        .from(creditAccounts)
        .where(eq(creditAccounts.userId, auth.userId))
        .limit(1)
      const latestAcc = latestAccRows[0]
      if (latestAcc) {
        await db
          .update(creditAccounts)
          .set({
            balance: Math.max(0, latestAcc.balance - creditsCharged),
            reserved: Math.max(0, latestAcc.reserved - reserveAmount),
            updatedAt: new Date(),
          })
          .where(eq(creditAccounts.userId, auth.userId))
      }

      await db
        .update(creditReservations)
        .set({ status: 'settled' })
        .where(eq(creditReservations.id, reservationId))

      const usageId = `usg_${randomUUID()}`
      await db.insert(usageEvents).values({
        id: usageId,
        userId: auth.userId,
        appId: auth.appId ?? 'unknown',
        model: body.model,
        promptTokens,
        completionTokens,
        creditsCharged,
      })

      await db.insert(creditLedger).values({
        id: `led_${randomUUID()}`,
        userId: auth.userId,
        delta: -creditsCharged,
        reason: `ai:${body.model}`,
        refId: usageId,
      })

      return creditsCharged
    }

    // 2. Route to real upstream OpenAI-compatible provider if key is configured and model isn't demo
    if (config.openaiApiKey && body.model !== 'okay/demo-llm') {
      const upstreamUrl = `${(config.openaiBaseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`
      const upstreamResp = await fetch(upstreamUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${config.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: body.model,
          messages: body.messages,
          stream: true,
          stream_options: { include_usage: true },
          max_tokens: body.max_tokens,
          temperature: body.temperature,
        }),
      })

      if (!upstreamResp.ok || !upstreamResp.body) {
        // Release reservation on upstream failure
        const latestAcc = (
          await db
            .select()
            .from(creditAccounts)
            .where(eq(creditAccounts.userId, auth.userId))
            .limit(1)
        )[0]
        if (latestAcc) {
          await db
            .update(creditAccounts)
            .set({ reserved: Math.max(0, latestAcc.reserved - reserveAmount) })
            .where(eq(creditAccounts.userId, auth.userId))
        }
        await db
          .update(creditReservations)
          .set({ status: 'released' })
          .where(eq(creditReservations.id, reservationId))
        return c.json({ error: `Upstream AI error: HTTP ${upstreamResp.status}` }, 502)
      }

      const reader = upstreamResp.body.getReader()
      const encoder = new TextEncoder()
      const decoder = new TextDecoder()
      let promptTokens = 20
      let completionTokens = 20

      const stream = new ReadableStream({
        async start(controller) {
          let buf = ''
          try {
            while (true) {
              const { value, done } = await reader.read()
              if (done) break
              const text = decoder.decode(value, { stream: true })
              controller.enqueue(encoder.encode(text))
              buf += text
              for (const line of buf.split('\n')) {
                if (!line.startsWith('data:') || line.includes('[DONE]')) continue
                try {
                  const parsed = JSON.parse(line.slice(5).trim()) as {
                    usage?: { prompt_tokens?: number; completion_tokens?: number }
                  }
                  if (parsed.usage) {
                    promptTokens = parsed.usage.prompt_tokens ?? promptTokens
                    completionTokens = parsed.usage.completion_tokens ?? completionTokens
                  }
                } catch {
                  // ignore partial line
                }
              }
            }
            await settleCredits(promptTokens, completionTokens)
            controller.close()
          } catch (err) {
            await settleCredits(promptTokens, completionTokens)
            controller.error(err)
          }
        },
      })

      return new Response(stream, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
        },
      })
    }

    // 3. Built-in deterministic streaming provider (`okay/demo-llm`) for zero-secret E2E & local dev
    const lastUserMsg =
      [...body.messages].reverse().find((m) => m.role === 'user')?.content ?? ''
    const replyText = `[OkayBase AI] Processed locally-synced request: "${lastUserMsg.slice(0, 120)}". Ready for desktop execution.`
    const tokens = replyText.split(' ')
    const promptTokens = Math.max(12, Math.ceil(lastUserMsg.length / 4))
    const completionTokens = Math.max(10, tokens.length * 2)

    if (!body.stream) {
      const creditsCharged = await settleCredits(promptTokens, completionTokens)
      return c.json({
        id: `chatcmpl_${randomUUID()}`,
        model: body.model,
        choices: [{ index: 0, message: { role: 'assistant', content: replyText }, finish_reason: 'stop' }],
        usage: {
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          total_tokens: promptTokens + completionTokens,
          credits_charged: creditsCharged,
        },
      })
    }

    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      async start(controller) {
        const chatId = `chatcmpl_${randomUUID()}`
        for (let i = 0; i < tokens.length; i++) {
          const piece = (i === 0 ? '' : ' ') + tokens[i]
          const chunk = {
            id: chatId,
            object: 'chat.completion.chunk',
            model: body.model,
            choices: [{ index: 0, delta: { content: piece }, finish_reason: null }],
          }
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`))
          await new Promise((r) => setTimeout(r, 8))
        }
        const creditsCharged = await settleCredits(promptTokens, completionTokens)
        const finalChunk = {
          id: chatId,
          object: 'chat.completion.chunk',
          model: body.model,
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
          usage: {
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: promptTokens + completionTokens,
            credits_charged: creditsCharged,
          },
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(finalChunk)}\n\n`))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })

    return new Response(stream, {
      status: 200,
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
      },
    })
  })

  return app
}
