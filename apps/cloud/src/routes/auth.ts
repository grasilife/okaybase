import { randomBytes, randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { sha256Hex } from '@okaybase/protocol/crypto'
import type { CloudDb } from '../db/index.js'
import { creditAccounts, creditLedger, desktopAuthCodes, sessions, users } from '../db/schema.js'
import { hashPassword, signJwt, verifyJwt, verifyPassword, type JwtClaims } from '../lib/jwt.js'

export interface AuthContext {
  userId: string
  email: string
  role: string
  deviceId?: string
  appId?: string
}

export async function resolveAuthFromRequest(
  authHeader: string | undefined,
  db: CloudDb,
  jwtSecret: string,
): Promise<AuthContext | null> {
  if (!authHeader?.startsWith('Bearer ')) return null
  const token = authHeader.slice(7).trim()
  if (!token) return null

  const jwt = verifyJwt(token, jwtSecret)
  if (jwt) {
    return {
      userId: jwt.sub,
      email: jwt.email,
      role: jwt.role,
      deviceId: jwt.deviceId,
      appId: jwt.appId,
    }
  }

  // Fallback to opaque session token
  const tokenHash = sha256Hex(token)
  const rows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1)
  const sess = rows[0]
  if (!sess || sess.expiresAt.getTime() < Date.now()) return null

  const userRows = await db.select().from(users).where(eq(users.id, sess.userId)).limit(1)
  const user = userRows[0]
  if (!user) return null
  return {
    userId: user.id,
    email: user.email,
    role: user.role,
    deviceId: sess.deviceId ?? undefined,
  }
}

export function createAuthRouter(db: CloudDb, jwtSecret: string) {
  const app = new Hono()

  const RegisterSchema = z.object({
    email: z.string().email(),
    password: z.string().min(6),
    name: z.string().min(1).max(80).default('Developer'),
  })

  app.post('/api/auth/register', async (c) => {
    const body = RegisterSchema.parse(await c.req.json())
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, body.email.toLowerCase()))
      .limit(1)
    if (existing[0]) {
      return c.json({ error: 'Email already registered' }, 409)
    }

    const userId = `usr_${randomUUID()}`
    await db.insert(users).values({
      id: userId,
      email: body.email.toLowerCase(),
      name: body.name,
      passwordHash: hashPassword(body.password),
      role: 'developer',
    })

    // Grant starter credits so new developers can test AI Gateway immediately
    await db.insert(creditAccounts).values({
      userId,
      balance: 200,
      reserved: 0,
    })
    await db.insert(creditLedger).values({
      id: `led_${randomUUID()}`,
      userId,
      delta: 200,
      reason: 'welcome_starter_credits',
    })

    const accessToken = signJwt({ sub: userId, email: body.email.toLowerCase(), role: 'developer' }, jwtSecret, 86400)
    const refreshToken = `okr_${randomBytes(24).toString('hex')}`
    await db.insert(sessions).values({
      id: `ses_${randomUUID()}`,
      userId,
      tokenHash: sha256Hex(refreshToken),
      kind: 'web',
      expiresAt: new Date(Date.now() + 30 * 86400 * 1000),
    })

    return c.json(
      {
        user: { id: userId, email: body.email.toLowerCase(), name: body.name, role: 'developer' },
        accessToken,
        refreshToken,
      },
      201,
    )
  })

  const LoginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
    deviceId: z.string().optional(),
  })

  app.post('/api/auth/login', async (c) => {
    const body = LoginSchema.parse(await c.req.json())
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, body.email.toLowerCase()))
      .limit(1)
    const user = rows[0]
    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      return c.json({ error: 'Invalid credentials' }, 401)
    }

    const accessToken = signJwt(
      { sub: user.id, email: user.email, role: user.role, deviceId: body.deviceId },
      jwtSecret,
      86400,
    )
    const refreshToken = `okr_${randomBytes(24).toString('hex')}`
    await db.insert(sessions).values({
      id: `ses_${randomUUID()}`,
      userId: user.id,
      tokenHash: sha256Hex(refreshToken),
      kind: body.deviceId ? 'desktop_refresh' : 'web',
      deviceId: body.deviceId ?? null,
      expiresAt: new Date(Date.now() + 30 * 86400 * 1000),
    })

    return c.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      accessToken,
      refreshToken,
    })
  })

  app.get('/api/auth/me', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)
    const rows = await db.select().from(users).where(eq(users.id, auth.userId)).limit(1)
    const user = rows[0]
    if (!user) return c.json({ error: 'Unauthorized' }, 401)
    return c.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    })
  })

  /**
   * RFC 8252 Desktop Loopback Flow:
   * - POST /api/desktop/authorize (authenticated user mints one-time code for loopback redirect)
   * - GET  /api/desktop/login?redirect=http://127.0.0.1:<port>/callback&state=...
   */
  app.post('/api/desktop/authorize', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)
    const { redirect, state } = z
      .object({
        redirect: z.string().url(),
        state: z.string().min(8),
      })
      .parse(await c.req.json())

    const parsedRedirect = new URL(redirect)
    if (
      parsedRedirect.hostname !== '127.0.0.1' &&
      parsedRedirect.hostname !== 'localhost'
    ) {
      return c.json({ error: 'Desktop loopback redirect must target 127.0.0.1 or localhost' }, 400)
    }

    const code = `okc_${randomBytes(16).toString('hex')}`
    await db.insert(desktopAuthCodes).values({
      code,
      userId: auth.userId,
      state,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      used: false,
    })

    parsedRedirect.searchParams.set('code', code)
    parsedRedirect.searchParams.set('state', state)
    return c.json({ code, redirectUrl: parsedRedirect.toString() })
  })

  app.post('/api/desktop/exchange', async (c) => {
    const { code, deviceId } = z
      .object({
        code: z.string().min(1),
        deviceId: z.string().min(1).default('dev-machine'),
      })
      .parse(await c.req.json())

    const rows = await db
      .select()
      .from(desktopAuthCodes)
      .where(eq(desktopAuthCodes.code, code))
      .limit(1)
    const entry = rows[0]
    if (!entry || entry.used || entry.expiresAt.getTime() < Date.now()) {
      return c.json({ error: 'Invalid or expired desktop auth code' }, 400)
    }

    await db.update(desktopAuthCodes).set({ used: true }).where(eq(desktopAuthCodes.code, code))

    const userRows = await db.select().from(users).where(eq(users.id, entry.userId)).limit(1)
    const user = userRows[0]
    if (!user) return c.json({ error: 'User not found' }, 404)

    const refreshToken = `okr_${randomBytes(24).toString('hex')}`
    await db.insert(sessions).values({
      id: `ses_${randomUUID()}`,
      userId: user.id,
      tokenHash: sha256Hex(refreshToken),
      kind: 'desktop_refresh',
      deviceId,
      expiresAt: new Date(Date.now() + 30 * 86400 * 1000),
    })

    const accessToken = signJwt(
      { sub: user.id, email: user.email, role: user.role, deviceId },
      jwtSecret,
      3600,
    )

    return c.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      accessToken,
      refreshToken,
    })
  })

  // Mint short-lived JWT scoped to deviceId + appId (prevents stolen tokens from escaping app scope)
  app.post('/api/desktop/app-token', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)
    const { appId, deviceId } = z
      .object({
        appId: z.string().min(1),
        deviceId: z.string().min(1).default(auth.deviceId ?? 'default-device'),
      })
      .parse(await c.req.json())

    const claims: Omit<JwtClaims, 'exp'> = {
      sub: auth.userId,
      email: auth.email,
      role: auth.role,
      deviceId,
      appId,
    }
    const token = signJwt(claims, jwtSecret, 900)
    return c.json({ token, expiresInSec: 900 })
  })

  return app
}
