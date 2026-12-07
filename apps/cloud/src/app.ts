import fs from 'node:fs'
import path from 'node:path'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { ZodError } from 'zod'
import { OkayError } from '@okaybase/protocol'
import { generateEd25519KeyPair, type Ed25519KeyPair } from '@okaybase/protocol/crypto'
import { openCloudDatabase, type CloudDatabaseHandle } from './db/index.js'
import { createAiGatewayRouter } from './routes/ai-gateway.js'
import { createAuthRouter } from './routes/auth.js'
import { createBillingRouter } from './routes/billing.js'
import { createRegistryRouter } from './routes/registry.js'
import { createRuntimesRouter } from './routes/runtimes.js'
import { createSyncRouter } from './routes/sync.js'
import { LocalBlobStore, R2BlobStore, type BlobStore } from './storage/blob-store.js'
import { seedExternalCatalog } from './seed/external-catalog.js'

export interface CloudAppConfig {
  dataDir?: string
  inMemory?: boolean
  seedExternal?: boolean
  databaseUrl?: string
  jwtSecret?: string
  signingKeys?: Ed25519KeyPair
  r2?: {
    endpoint: string
    bucket: string
    accessKeyId: string
    secretAccessKey: string
  }
  openaiApiKey?: string
  openaiBaseUrl?: string
  stripeWebhookSecret?: string
  allowManualTopup?: boolean
}

export interface CloudAppInstance {
  app: Hono
  dbHandle: CloudDatabaseHandle
  blobs: BlobStore
  signingKeys: Ed25519KeyPair
  jwtSecret: string
  listenNode: (port?: number) => Promise<{ port: number; url: string; close: () => Promise<void> }>
  close: () => Promise<void>
}

function loadOrCreateSigningKeys(dataDir: string, inMemory: boolean): Ed25519KeyPair {
  if (process.env.PLATFORM_SIGNING_PRIVATE_KEY && process.env.PLATFORM_SIGNING_PUBLIC_KEY) {
    return {
      keyId: process.env.PLATFORM_SIGNING_KEY_ID ?? 'okaybase-platform-v1',
      privateKeyPem: process.env.PLATFORM_SIGNING_PRIVATE_KEY,
      publicKeyPem: process.env.PLATFORM_SIGNING_PUBLIC_KEY,
    }
  }
  if (inMemory) {
    return generateEd25519KeyPair('okaybase-dev-v1')
  }
  const keyPath = path.join(dataDir, 'platform-signing.json')
  if (fs.existsSync(keyPath)) {
    return JSON.parse(fs.readFileSync(keyPath, 'utf8')) as Ed25519KeyPair
  }
  fs.mkdirSync(dataDir, { recursive: true })
  const pair = generateEd25519KeyPair('okaybase-dev-v1')
  fs.writeFileSync(keyPath, JSON.stringify(pair, null, 2), 'utf8')
  return pair
}

export async function createCloudApp(config: CloudAppConfig = {}): Promise<CloudAppInstance> {
  const dataDir = path.resolve(config.dataDir ?? './data/cloud')
  const inMemory = config.inMemory ?? false
  const jwtSecret =
    config.jwtSecret ?? process.env.OKAYBASE_JWT_SECRET ?? 'okaybase-dev-jwt-secret-change-in-prod'

  const dbHandle = await openCloudDatabase({
    databaseUrl: config.databaseUrl ?? process.env.DATABASE_URL,
    pgliteDir: inMemory ? 'memory://' : path.join(dataDir, 'pg'),
  })

  const blobs: BlobStore = config.r2
    ? new R2BlobStore(config.r2)
    : new LocalBlobStore(path.join(dataDir, 'blobs'))

  if (config.seedExternal) {
    await seedExternalCatalog(dbHandle.db)
  }

  const signingKeys = config.signingKeys ?? loadOrCreateSigningKeys(dataDir, inMemory)

  const app = new Hono()

  app.use(
    '*',
    cors({
      origin: (origin) => origin || '*',
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
    }),
  )

  app.onError((err, c) => {
    if (err instanceof ZodError) {
      return c.json({ error: 'Validation failed', issues: err.issues }, 400)
    }
    if (err instanceof OkayError) {
      return c.json(err.toJSON(), 400)
    }
    console.error('[cloud error]', err)
    return c.json({ error: err instanceof Error ? err.message : 'Internal server error' }, 500)
  })

  app.get('/health', (c) =>
    c.json({ ok: true, service: 'okaybase-cloud', time: new Date().toISOString() }),
  )

  app.route('/', createAuthRouter(dbHandle.db, jwtSecret))
  app.route('/', createRegistryRouter(dbHandle.db, blobs, signingKeys, jwtSecret))
  app.route(
    '/',
    createAiGatewayRouter(dbHandle.db, jwtSecret, {
      openaiApiKey: config.openaiApiKey ?? process.env.OPENAI_API_KEY,
      openaiBaseUrl: config.openaiBaseUrl ?? process.env.OPENAI_BASE_URL,
    }),
  )
  app.route(
    '/',
    createBillingRouter(dbHandle.db, jwtSecret, {
      stripeWebhookSecret: config.stripeWebhookSecret,
      allowManualTopup: config.allowManualTopup,
    }),
  )
  app.route('/', createSyncRouter(dbHandle.db, jwtSecret))
  app.route('/', createRuntimesRouter(signingKeys))

  const listenNode = async (port = 0) => {
    const server = serve({
      fetch: app.fetch,
      port,
      hostname: '127.0.0.1',
    })
    await new Promise<void>((resolve) => {
      server.once('listening', () => resolve())
    })
    const addr = server.address()
    const boundPort = typeof addr === 'object' && addr ? addr.port : port
    return {
      port: boundPort,
      url: `http://127.0.0.1:${boundPort}`,
      close: async () => {
        await new Promise<void>((resolve) => server.close(() => resolve()))
      },
    }
  }

  return {
    app,
    dbHandle,
    blobs,
    signingKeys,
    jwtSecret,
    listenNode,
    close: async () => {
      await dbHandle.close()
    },
  }
}
