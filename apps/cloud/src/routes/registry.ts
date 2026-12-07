import { randomUUID } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  AppManifestSchema,
  FileManifestSchema,
  OkayErrorCode,
  RevocationListSchema,
  type RevocationList,
  type SignedPackagePayload,
  type TrustTier,
} from '@okaybase/protocol'
import { signEnvelope, type Ed25519KeyPair } from '@okaybase/protocol/crypto'
import type { CloudDb } from '../db/index.js'
import { apps, appVersions, revocations } from '../db/schema.js'
import type { BlobStore } from '../storage/blob-store.js'
import { resolveAuthFromRequest } from './auth.js'

export function createRegistryRouter(
  db: CloudDb,
  blobs: BlobStore,
  signingKeys: Ed25519KeyPair,
  jwtSecret: string,
) {
  const app = new Hono()

  app.get('/api/registry/public-key', (c) => {
    return c.json({
      keyId: signingKeys.keyId,
      publicKeyPem: signingKeys.publicKeyPem,
    })
  })

  app.get('/api/registry/crl', async (c) => {
    const rows = await db.select().from(revocations)
    const revokedAppIds: string[] = []
    const revokedVersions: Array<{ appId: string; version: string; reason?: string }> = []
    for (const r of rows) {
      if (!r.version) {
        revokedAppIds.push(r.appId)
      } else {
        revokedVersions.push({ appId: r.appId, version: r.version, reason: r.reason })
      }
    }
    const crl: RevocationList = RevocationListSchema.parse({
      issuedAt: new Date().toISOString(),
      revokedAppIds,
      revokedVersions,
    })
    return c.json(signEnvelope(crl, signingKeys.privateKeyPem, signingKeys.keyId))
  })

  app.get('/api/registry/catalog', async (c) => {
    const rows = await db.select().from(apps).orderBy(desc(apps.updatedAt))
    const enriched = await Promise.all(
      rows.map(async (r) => {
        const verRows = await db
          .select()
          .from(appVersions)
          .where(and(eq(appVersions.appId, r.appId), eq(appVersions.version, r.latestVersion)))
          .limit(1)
        const manifest = (verRows[0]?.envelope as {
          payload?: { manifest?: Record<string, unknown> }
        } | undefined)?.payload?.manifest
        return {
          appId: r.appId,
          name: r.name,
          description: r.description,
          tagline: typeof manifest?.tagline === 'string' ? manifest.tagline : undefined,
          category: typeof manifest?.category === 'string' ? manifest.category : undefined,
          accentColor: typeof manifest?.accentColor === 'string' ? manifest.accentColor : undefined,
          features: Array.isArray(manifest?.features) ? manifest.features : undefined,
          author: typeof manifest?.author === 'string' ? manifest.author : undefined,
          localFns: Array.isArray(manifest?.localFns) ? manifest.localFns : undefined,
          latestVersion: r.latestVersion,
          trust: r.trust,
          permissions: r.permissions,
          runtimes: r.runtimes,
          updatedAt: r.updatedAt.toISOString(),
        }
      }),
    )
    return c.json({ apps: enriched })
  })

  app.get('/api/registry/apps/:appId/latest', async (c) => {
    const appId = c.req.param('appId')
    const appRows = await db.select().from(apps).where(eq(apps.appId, appId)).limit(1)
    const appRow = appRows[0]
    if (!appRow) {
      return c.json({ error: 'App not found' }, 404)
    }
    const verRows = await db
      .select()
      .from(appVersions)
      .where(and(eq(appVersions.appId, appId), eq(appVersions.version, appRow.latestVersion)))
      .limit(1)
    const verRow = verRows[0]
    if (!verRow) {
      return c.json({ error: 'Version not found' }, 404)
    }
    return c.json(verRow.envelope)
  })

  app.post('/api/registry/publish/init', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)

    const body = z
      .object({
        manifest: AppManifestSchema,
        fileManifest: FileManifestSchema,
      })
      .parse(await c.req.json())

    const seen = new Set<string>()
    const missingHashes: string[] = []
    for (const entry of Object.values(body.fileManifest.files)) {
      if (seen.has(entry.sha256)) continue
      seen.add(entry.sha256)
      const exists = await blobs.has(entry.sha256)
      if (!exists) {
        missingHashes.push(entry.sha256)
      }
    }

    return c.json({
      missingHashes,
      existingCount: seen.size - missingHashes.length,
    })
  })

  app.put('/api/registry/blobs/:sha256', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)

    const sha256 = c.req.param('sha256')
    const buf = Buffer.from(await c.req.arrayBuffer())
    try {
      await blobs.put(sha256, buf)
      return c.json({ ok: true, sha256, size: buf.length })
    } catch (err) {
      return c.json(
        {
          code: OkayErrorCode.BLOB_HASH_MISMATCH,
          error: err instanceof Error ? err.message : String(err),
        },
        400,
      )
    }
  })

  app.get('/api/registry/blobs/:sha256', async (c) => {
    const sha256 = c.req.param('sha256')
    const buf = await blobs.get(sha256)
    if (!buf) {
      return c.json({ error: 'Blob not found' }, 404)
    }
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'content-type': 'application/octet-stream',
        'cache-control': 'public, max-age=31536000, immutable',
      },
    })
  })

  app.post('/api/registry/publish/commit', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)

    const body = z
      .object({
        manifest: AppManifestSchema,
        fileManifest: FileManifestSchema,
        channel: z.enum(['stable', 'beta', 'alpha']).default('stable'),
      })
      .parse(await c.req.json())

    // Verify all declared blobs actually exist in storage
    for (const [relPath, entry] of Object.entries(body.fileManifest.files)) {
      const ok = await blobs.has(entry.sha256)
      if (!ok) {
        return c.json(
          { error: `Missing blob ${entry.sha256} for ${relPath}` },
          400,
        )
      }
    }

    // Server assigns trust tier (developers cannot self-assign 'official')
    const existingAppRows = await db
      .select()
      .from(apps)
      .where(eq(apps.appId, body.manifest.appId))
      .limit(1)
    const existingApp = existingAppRows[0]
    if (existingApp && existingApp.ownerUserId !== auth.userId && auth.role !== 'admin') {
      return c.json({ error: 'Forbidden: app owned by another publisher' }, 403)
    }

    const assignedTrust: TrustTier =
      auth.role === 'admin' ? 'official' : existingApp?.trust === 'verified' ? 'verified' : 'community'

    const payload: SignedPackagePayload = {
      manifest: body.manifest,
      fileManifest: body.fileManifest,
      trust: assignedTrust,
      publishedAt: new Date().toISOString(),
      publisherId: auth.userId,
    }

    const envelope = signEnvelope(payload, signingKeys.privateKeyPem, signingKeys.keyId)

    await db
      .insert(apps)
      .values({
        appId: body.manifest.appId,
        ownerUserId: auth.userId,
        name: body.manifest.name,
        description: body.manifest.description,
        trust: assignedTrust,
        latestVersion: body.manifest.version,
        permissions: body.manifest.permissions,
        runtimes: body.manifest.runtimes,
      })
      .onConflictDoUpdate({
        target: apps.appId,
        set: {
          name: body.manifest.name,
          description: body.manifest.description,
          latestVersion: body.manifest.version,
          permissions: body.manifest.permissions,
          runtimes: body.manifest.runtimes,
          updatedAt: new Date(),
        },
      })

    await db
      .insert(appVersions)
      .values({
        id: `ver_${randomUUID()}`,
        appId: body.manifest.appId,
        version: body.manifest.version,
        channel: body.channel,
        envelope: envelope as unknown as Record<string, unknown>,
      })
      .onConflictDoUpdate({
        target: [appVersions.appId, appVersions.version],
        set: {
          channel: body.channel,
          envelope: envelope as unknown as Record<string, unknown>,
        },
      })

    return c.json({ ok: true, trust: assignedTrust, envelope }, 201)
  })

  app.post('/api/registry/revoke', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)

    const body = z
      .object({
        appId: z.string().min(1),
        version: z.string().optional(),
        reason: z.string().default('security'),
      })
      .parse(await c.req.json())

    // Allow publisher of app or admin to revoke
    const appRows = await db.select().from(apps).where(eq(apps.appId, body.appId)).limit(1)
    const appRow = appRows[0]
    if (appRow && appRow.ownerUserId !== auth.userId && auth.role !== 'admin') {
      return c.json({ error: 'Forbidden' }, 403)
    }

    await db.insert(revocations).values({
      id: `rev_${randomUUID()}`,
      appId: body.appId,
      version: body.version ?? null,
      reason: body.reason,
    })

    return c.json({ ok: true })
  })

  return app
}
