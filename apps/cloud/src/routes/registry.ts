import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  AppCategorySchema,
  AppIdSchema,
  AppManifestSchema,
  AppPlatformsSchema,
  FileManifestSchema,
  OkayErrorCode,
  RevocationListSchema,
  SemverSchema,
  type RevocationList,
  type SignedPackagePayload,
  type TrustTier,
} from '@okaybase/protocol'
import { signEnvelope, type Ed25519KeyPair } from '@okaybase/protocol/crypto'
import type { CloudDb } from '../db/index.js'
import { appReviews, apps, appVersions, revocations } from '../db/schema.js'
import type { BlobStore } from '../storage/blob-store.js'
import { resolveAuthFromRequest } from './auth.js'

const SCREENSHOTS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../assets/screenshots',
)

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
    const allReviews = await db.select().from(appReviews)
    const reviewAgg = new Map<string, { sum: number; count: number }>()
    for (const rev of allReviews) {
      const cur = reviewAgg.get(rev.appId) ?? { sum: 0, count: 0 }
      cur.sum += rev.rating
      cur.count += 1
      reviewAgg.set(rev.appId, cur)
    }

    const enriched = await Promise.all(
      rows.map(async (r) => {
        const meta = (r.metadata ?? {}) as Record<string, unknown>
        let manifest: Record<string, unknown> | undefined
        if (r.listingType !== 'external') {
          const verRows = await db
            .select()
            .from(appVersions)
            .where(and(eq(appVersions.appId, r.appId), eq(appVersions.version, r.latestVersion)))
            .limit(1)
          manifest = (verRows[0]?.envelope as {
            payload?: { manifest?: Record<string, unknown> }
          } | undefined)?.payload?.manifest
        }

        const agg = reviewAgg.get(r.appId)
        const ratingCount = agg?.count ?? 0
        const ratingAvg = agg && agg.count > 0 ? Number((agg.sum / agg.count).toFixed(1)) : 4.9

        const tagline =
          (typeof manifest?.tagline === 'string' ? manifest.tagline : undefined) ??
          (typeof meta.tagline === 'string' ? meta.tagline : undefined)
        const category =
          (typeof manifest?.category === 'string' ? manifest.category : undefined) ??
          (typeof meta.category === 'string' ? meta.category : undefined)
        const accentColor =
          (typeof manifest?.accentColor === 'string' ? manifest.accentColor : undefined) ??
          (typeof meta.accentColor === 'string' ? meta.accentColor : undefined)
        const features =
          (Array.isArray(manifest?.features) ? manifest.features : undefined) ??
          (Array.isArray(meta.features) ? meta.features : undefined)
        const author =
          (typeof manifest?.author === 'string' ? manifest.author : undefined) ??
          (typeof meta.author === 'string' ? meta.author : undefined)
        const screenshots =
          (Array.isArray(manifest?.screenshots) ? manifest.screenshots : undefined) ??
          (Array.isArray(meta.screenshots) ? meta.screenshots : [])
        const releaseNotes =
          (typeof manifest?.releaseNotes === 'string' ? manifest.releaseNotes : undefined) ??
          (typeof meta.releaseNotes === 'string' ? meta.releaseNotes : undefined)
        const homepageUrl =
          (typeof manifest?.homepageUrl === 'string' ? manifest.homepageUrl : undefined) ??
          (typeof meta.homepageUrl === 'string' ? meta.homepageUrl : undefined)

        return {
          appId: r.appId,
          name: r.name,
          description: r.description,
          listingType: (r.listingType === 'external' ? 'external' : 'okaybase') as 'okaybase' | 'external',
          tagline,
          category,
          accentColor,
          features,
          author,
          homepageUrl,
          releaseNotes,
          screenshots,
          platforms: meta.platforms,
          ratingAvg,
          ratingCount,
          downloadsCount: typeof meta.downloadsCount === 'number' ? meta.downloadsCount : 0,
          featuredRank: typeof meta.featuredRank === 'number' ? meta.featuredRank : undefined,
          localFns: Array.isArray(manifest?.localFns) ? manifest.localFns : undefined,
          latestVersion: r.latestVersion,
          trust: r.trust,
          permissions: r.permissions,
          runtimes: r.runtimes,
          updatedAt: r.updatedAt.toISOString(),
        }
      }),
    )
    enriched.sort((a, b) => {
      if (a.listingType !== b.listingType) return a.listingType === 'okaybase' ? -1 : 1
      return (a.featuredRank ?? 999) - (b.featuredRank ?? 999)
    })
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

    const metadata = {
      tagline: body.manifest.tagline,
      category: body.manifest.category,
      accentColor: body.manifest.accentColor,
      features: body.manifest.features,
      screenshots: body.manifest.screenshots ?? [],
      releaseNotes: body.manifest.releaseNotes,
      homepageUrl: body.manifest.homepageUrl,
      author: body.manifest.author,
    }

    await db
      .insert(apps)
      .values({
        appId: body.manifest.appId,
        ownerUserId: auth.userId,
        name: body.manifest.name,
        description: body.manifest.description,
        listingType: 'okaybase',
        trust: assignedTrust,
        latestVersion: body.manifest.version,
        permissions: body.manifest.permissions,
        runtimes: body.manifest.runtimes,
        metadata,
      })
      .onConflictDoUpdate({
        target: apps.appId,
        set: {
          name: body.manifest.name,
          description: body.manifest.description,
          listingType: 'okaybase',
          latestVersion: body.manifest.version,
          permissions: body.manifest.permissions,
          runtimes: body.manifest.runtimes,
          metadata,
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

  // Submit / update an external software listing (Mac + Windows links)
  app.post('/api/registry/external', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)

    const body = z
      .object({
        appId: AppIdSchema,
        name: z.string().min(1).max(80),
        version: SemverSchema.default('1.0.0'),
        tagline: z.string().min(1).max(160),
        description: z.string().min(1).max(1000),
        category: AppCategorySchema.default('agents'),
        accentColor: z.string().default('#007AFF'),
        author: z.string().min(1).max(80).default('Community Developer'),
        homepageUrl: z.string().url(),
        releaseNotes: z.string().max(1000).optional(),
        features: z.array(z.string().max(160)).default([]),
        screenshots: z.array(z.string()).default([]),
        platforms: AppPlatformsSchema,
      })
      .parse(await c.req.json())

    const existing = await db.select().from(apps).where(eq(apps.appId, body.appId)).limit(1)
    if (existing[0] && existing[0].ownerUserId !== auth.userId && auth.role !== 'admin') {
      return c.json({ error: 'Forbidden: app owned by another publisher' }, 403)
    }

    const screenshots =
      body.screenshots.length > 0 ? body.screenshots : [`/api/assets/preview/${body.appId}.svg`]
    const trust: TrustTier = auth.role === 'admin' ? 'verified' : 'community'

    const metadata = {
      tagline: body.tagline,
      category: body.category,
      accentColor: body.accentColor,
      features: body.features.length > 0 ? body.features : [body.tagline],
      author: body.author,
      homepageUrl: body.homepageUrl,
      releaseNotes: body.releaseNotes ?? `• 提交至 OkayBase 混合应用市场 (v${body.version})`,
      screenshots,
      platforms: body.platforms,
      downloadsCount: 1,
    }

    await db
      .insert(apps)
      .values({
        appId: body.appId,
        ownerUserId: auth.userId,
        name: body.name,
        description: body.description,
        listingType: 'external',
        trust,
        latestVersion: body.version,
        permissions: [],
        runtimes: {},
        metadata,
      })
      .onConflictDoUpdate({
        target: apps.appId,
        set: {
          name: body.name,
          description: body.description,
          listingType: 'external',
          latestVersion: body.version,
          metadata,
          updatedAt: new Date(),
        },
      })

    return c.json({ ok: true, appId: body.appId, trust }, 201)
  })

  // Reviews: read & post user ratings/reviews
  app.get('/api/registry/apps/:appId/reviews', async (c) => {
    const appId = c.req.param('appId')
    const rows = await db
      .select()
      .from(appReviews)
      .where(eq(appReviews.appId, appId))
      .orderBy(desc(appReviews.createdAt))
      .limit(50)
    return c.json({
      reviews: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    })
  })

  app.post('/api/registry/apps/:appId/reviews', async (c) => {
    const auth = await resolveAuthFromRequest(c.req.header('authorization'), db, jwtSecret)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)
    const appId = c.req.param('appId')
    const body = z
      .object({
        rating: z.number().int().min(1).max(5),
        title: z.string().min(1).max(80),
        body: z.string().min(1).max(600),
        authorName: z.string().min(1).max(60).optional(),
      })
      .parse(await c.req.json())

    const id = `rev_${randomUUID()}`
    const authorName = body.authorName ?? auth.email.split('@')[0] ?? 'User'
    await db.insert(appReviews).values({
      id,
      appId,
      userId: auth.userId,
      authorName,
      rating: body.rating,
      title: body.title,
      body: body.body,
    })

    return c.json({ ok: true, id }, 201)
  })

  app.post('/api/registry/apps/:appId/download-hit', async (c) => {
    const appId = c.req.param('appId')
    const rows = await db.select().from(apps).where(eq(apps.appId, appId)).limit(1)
    const row = rows[0]
    if (!row) return c.json({ error: 'Not found' }, 404)
    const meta = (row.metadata ?? {}) as Record<string, unknown>
    const next = (typeof meta.downloadsCount === 'number' ? meta.downloadsCount : 0) + 1
    await db
      .update(apps)
      .set({ metadata: { ...meta, downloadsCount: next } })
      .where(eq(apps.appId, appId))
    return c.json({ ok: true, downloadsCount: next })
  })

  // Hosted real PNG screenshots
  app.get('/api/assets/screenshots/:file', (c) => {
    const file = path.basename(c.req.param('file'))
    const target = path.join(SCREENSHOTS_DIR, file)
    if (!fs.existsSync(target)) return c.json({ error: 'Screenshot not found' }, 404)
    const buf = fs.readFileSync(target)
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'content-type': file.endsWith('.svg') ? 'image/svg+xml' : 'image/png',
        'cache-control': 'public, max-age=300',
      },
    })
  })

  // Production-grade dynamic SVG UI preview for external apps
  app.get('/api/assets/preview/:slug', async (c) => {
    const slug = c.req.param('slug').replace(/\.svg$/i, '')
    const rows = await db.select().from(apps).where(eq(apps.appId, slug)).limit(1)
    const row = rows[0]
    const name = (row?.name ?? slug).replace(/[<>&"]/g, '')
    const meta = (row?.metadata ?? {}) as Record<string, unknown>
    const accent = String(meta.accentColor ?? '#007AFF')
    const tagline = String(meta.tagline ?? row?.description ?? '').slice(0, 48).replace(/[<>&"]/g, '')
    const author = String(meta.author ?? 'Official').replace(/[<>&"]/g, '')
    const version = String(row?.latestVersion ?? '1.0.0').replace(/[<>&"]/g, '')
    const platforms = (meta.platforms ?? {}) as { macos?: { url?: string }; windows?: { url?: string } }
    const platText = [platforms.macos ? 'macOS Apple Silicon' : '', platforms.windows ? 'Windows x64' : '']
      .filter(Boolean)
      .join('  ·  ')

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600" fill="none">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="960" y2="600" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#0F172A"/>
          <stop offset="100%" stop-color="${accent}"/>
        </linearGradient>
      </defs>
      <rect width="960" height="600" fill="url(#bg)"/>
      <circle cx="820" cy="120" r="220" fill="#FFFFFF" fill-opacity="0.06"/>
      <circle cx="140" cy="520" r="180" fill="#FFFFFF" fill-opacity="0.05"/>
      <rect x="64" y="54" width="832" height="492" rx="18" fill="#FFFFFF" fill-opacity="0.96"/>
      <rect x="64" y="54" width="832" height="44" rx="18" fill="#F3F4F6"/>
      <rect x="64" y="82" width="832" height="16" fill="#F3F4F6"/>
      <circle cx="92" cy="76" r="6" fill="#FF5F57"/>
      <circle cx="112" cy="76" r="6" fill="#FEBC2E"/>
      <circle cx="132" cy="76" r="6" fill="#28C840"/>
      <text x="160" y="81" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="13" font-weight="600" fill="#6B7280">${name} — v${version}</text>
      <rect x="64" y="98" width="210" height="448" fill="#F8FAFC"/>
      <rect x="84" y="124" width="170" height="36" rx="8" fill="${accent}" fill-opacity="0.14"/>
      <text x="100" y="147" font-family="-apple-system, sans-serif" font-size="13" font-weight="600" fill="${accent}">${name}</text>
      <rect x="84" y="176" width="150" height="10" rx="5" fill="#CBD5E1"/>
      <rect x="84" y="200" width="120" height="10" rx="5" fill="#E2E8F0"/>
      <rect x="84" y="224" width="140" height="10" rx="5" fill="#E2E8F0"/>
      <rect x="84" y="484" width="170" height="34" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="100" y="505" font-family="-apple-system, sans-serif" font-size="11.5" fill="#64748B">${author}</text>
      <text x="312" y="160" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="28" font-weight="700" fill="#111827">${name}</text>
      <text x="312" y="192" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="15" fill="#4B5563">${tagline}</text>
      <rect x="312" y="218" width="230" height="30" rx="15" fill="${accent}" fill-opacity="0.12"/>
      <text x="328" y="238" font-family="-apple-system, sans-serif" font-size="12" font-weight="600" fill="${accent}">${platText || 'macOS / Windows'}</text>
      <rect x="312" y="272" width="544" height="130" rx="14" fill="#0F172A"/>
      <rect x="336" y="298" width="220" height="12" rx="6" fill="#60A5FA" fill-opacity="0.85"/>
      <rect x="336" y="324" width="420" height="10" rx="5" fill="#94A3B8" fill-opacity="0.5"/>
      <rect x="336" y="346" width="360" height="10" rx="5" fill="#94A3B8" fill-opacity="0.4"/>
      <rect x="336" y="368" width="280" height="10" rx="5" fill="#34D399" fill-opacity="0.7"/>
      <rect x="312" y="422" width="262" height="92" rx="12" fill="#F8FAFC" stroke="#E2E8F0"/>
      <rect x="332" y="444" width="110" height="12" rx="6" fill="#1E293B"/>
      <rect x="332" y="468" width="210" height="10" rx="5" fill="#94A3B8"/>
      <rect x="594" y="422" width="262" height="92" rx="12" fill="#F8FAFC" stroke="#E2E8F0"/>
      <rect x="614" y="444" width="120" height="12" rx="6" fill="${accent}"/>
      <rect x="614" y="468" width="200" height="10" rx="5" fill="#94A3B8"/>
    </svg>`

    return new Response(svg, {
      status: 200,
      headers: {
        'content-type': 'image/svg+xml; charset=utf-8',
        'cache-control': 'public, max-age=300',
      },
    })
  })

  return app
}
