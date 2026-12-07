import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import type { CloudDb } from '../db/index.js'
import { creditAccounts, creditLedger, stripeEvents, usageEvents } from '../db/schema.js'
import { resolveAuthFromRequest } from './auth.js'

export interface BillingRouterOptions {
  stripeWebhookSecret?: string
  allowManualTopup?: boolean
}

function verifyStripeSignature(rawBody: string, header: string | undefined, secret: string): boolean {
  if (!header) return false
  let timestamp = ''
  const v1Signatures: string[] = []
  for (const part of header.split(',')) {
    const [k, v] = part.trim().split('=', 2)
    if (k === 't' && v) timestamp = v
    else if (k === 'v1' && v) v1Signatures.push(v)
  }
  if (!timestamp || v1Signatures.length === 0) return false
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex')
  const expectedBuf = Buffer.from(expected, 'hex')
  return v1Signatures.some((sig) => {
    try {
      const sigBuf = Buffer.from(sig, 'hex')
      return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)
    } catch {
      return false
    }
  })
}

export function createBillingRouter(
  db: CloudDb,
  jwtSecret: string,
  opts: BillingRouterOptions = {},
) {
  const app = new Hono()
  const allowManualTopup = opts.allowManualTopup ?? process.env.NODE_ENV !== 'production'
  const stripeWebhookSecret = opts.stripeWebhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET

  app.get('/api/billing/balance', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)
    const rows = await db
      .select()
      .from(creditAccounts)
      .where(eq(creditAccounts.userId, auth.userId))
      .limit(1)
    const acc = rows[0] ?? { userId: auth.userId, balance: 0, reserved: 0 }
    return c.json({
      balance: acc.balance,
      reserved: acc.reserved,
      available: acc.balance - acc.reserved,
    })
  })

  app.get('/api/billing/ledger', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)
    const ledger = await db
      .select()
      .from(creditLedger)
      .where(eq(creditLedger.userId, auth.userId))
      .orderBy(desc(creditLedger.createdAt))
      .limit(50)
    const usage = await db
      .select()
      .from(usageEvents)
      .where(eq(usageEvents.userId, auth.userId))
      .orderBy(desc(usageEvents.createdAt))
      .limit(50)
    return c.json({ ledger, usage })
  })

  app.post('/api/billing/topup', async (c) => {
    if (!allowManualTopup) {
      return c.json({ error: 'Manual top-up is disabled in production' }, 403)
    }
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)
    const { credits, reason } = z
      .object({
        credits: z.number().int().positive().max(100000),
        reason: z.string().default('manual_topup'),
      })
      .parse(await c.req.json())

    const existing = await db
      .select()
      .from(creditAccounts)
      .where(eq(creditAccounts.userId, auth.userId))
      .limit(1)
    if (existing[0]) {
      await db
        .update(creditAccounts)
        .set({ balance: existing[0].balance + credits, updatedAt: new Date() })
        .where(eq(creditAccounts.userId, auth.userId))
    } else {
      await db.insert(creditAccounts).values({
        userId: auth.userId,
        balance: credits,
        reserved: 0,
      })
    }

    await db.insert(creditLedger).values({
      id: `led_${randomUUID()}`,
      userId: auth.userId,
      delta: credits,
      reason,
    })

    const updated = (
      await db
        .select()
        .from(creditAccounts)
        .where(eq(creditAccounts.userId, auth.userId))
        .limit(1)
    )[0]!
    return c.json({ balance: updated.balance, available: updated.balance - updated.reserved })
  })

  // Idempotent Stripe webhook handler (dedupes via stripe_events.event_id)
  app.post('/api/billing/webhook/stripe', async (c) => {
    const rawBody = await c.req.text()
    if (stripeWebhookSecret) {
      const ok = verifyStripeSignature(rawBody, c.req.header('stripe-signature'), stripeWebhookSecret)
      if (!ok) {
        return c.json({ error: 'Invalid Stripe webhook signature' }, 401)
      }
    }

    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(rawBody)
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400)
    }

    const event = z
      .object({
        id: z.string().min(1),
        type: z.string().min(1),
        data: z.object({
          object: z.object({
            metadata: z
              .object({
                userId: z.string().min(1),
                credits: z.union([z.number(), z.string()]),
              })
              .optional(),
          }),
        }),
      })
      .parse(parsedJson)

    const already = await db
      .select()
      .from(stripeEvents)
      .where(eq(stripeEvents.eventId, event.id))
      .limit(1)
    if (already[0]) {
      return c.json({ ok: true, deduplicated: true })
    }

    await db.insert(stripeEvents).values({
      eventId: event.id,
      eventType: event.type,
    })

    const meta = event.data.object.metadata
    if (event.type === 'checkout.session.completed' && meta?.userId) {
      const credits = Number(meta.credits)
      if (Number.isFinite(credits) && credits > 0) {
        const existing = await db
          .select()
          .from(creditAccounts)
          .where(eq(creditAccounts.userId, meta.userId))
          .limit(1)
        if (existing[0]) {
          await db
            .update(creditAccounts)
            .set({ balance: existing[0].balance + credits, updatedAt: new Date() })
            .where(eq(creditAccounts.userId, meta.userId))
        } else {
          await db.insert(creditAccounts).values({
            userId: meta.userId,
            balance: credits,
            reserved: 0,
          })
        }
        await db.insert(creditLedger).values({
          id: `led_${randomUUID()}`,
          userId: meta.userId,
          delta: credits,
          reason: 'stripe_checkout',
          refId: event.id,
        })
      }
    }

    return c.json({ ok: true, deduplicated: false })
  })

  return app
}
