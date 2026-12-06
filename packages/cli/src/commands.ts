import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  AppManifestSchema,
  FileManifestSchema,
  RevocationListSchema,
  SignedEnvelopeSchema,
  SignedPayloadSchema,
  type AppManifest,
  type FileManifest,
} from '@okaybase/protocol'
import { sha256Hex, verifyEnvelope } from '@okaybase/protocol/crypto'

export interface PublishResult {
  appId: string
  version: string
  trust: string
  totalBlobs: number
  uploadedBlobs: number
  reusedBlobs: number
}

export function initApp(opts: { targetDir: string; appId?: string; name?: string }): void {
  const cliDir = path.dirname(fileURLToPath(import.meta.url))
  const templateDir = path.resolve(cliDir, '../../create-app')
  const destDir = path.resolve(opts.targetDir)
  const appId =
    opts.appId ??
    path
      .basename(destDir)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
  const appName = opts.name ?? appId

  fs.mkdirSync(destDir, { recursive: true })
  const copyWalk = (src: string, dst: string) => {
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('dist')) continue
      const srcFull = path.join(src, entry.name)
      const dstFull = path.join(dst, entry.name)
      if (entry.isDirectory()) {
        fs.mkdirSync(dstFull, { recursive: true })
        copyWalk(srcFull, dstFull)
      } else if (entry.isFile()) {
        let content = fs.readFileSync(srcFull, 'utf8')
        content = content
          .replaceAll('@okaybase/template-create-app', appId)
          .replaceAll('{{APP_ID}}', appId)
          .replaceAll('{{APP_NAME}}', appName)
        fs.writeFileSync(dstFull, content, 'utf8')
      }
    }
  }
  copyWalk(templateDir, destDir)
}

export function buildApp(opts: { projectDir: string; target?: 'web' | 'desktop' | 'all' }): void {
  const cwd = path.resolve(opts.projectDir)
  const target = opts.target ?? 'all'
  const runTarget = (t: 'web' | 'desktop') => {
    const res = spawnSync('pnpm', ['exec', 'vite', 'build'], {
      cwd,
      stdio: 'inherit',
      env: {
        ...process.env,
        OKAYBASE_TARGET: t,
      },
    })
    if (res.status !== 0) {
      throw new Error(`Vite build failed for target=${t} (exit ${res.status})`)
    }
  }
  if (target === 'web' || target === 'all') runTarget('web')
  if (target === 'desktop' || target === 'all') runTarget('desktop')
}

export async function publishPackage(opts: {
  pkgDir: string
  registryUrl: string
  token: string
  channel?: 'stable' | 'beta' | 'alpha'
}): Promise<PublishResult> {
  const pkgDir = path.resolve(opts.pkgDir)
  const manifest = AppManifestSchema.parse(
    JSON.parse(fs.readFileSync(path.join(pkgDir, 'manifest.json'), 'utf8')),
  )
  const fileManifest = FileManifestSchema.parse(
    JSON.parse(fs.readFileSync(path.join(pkgDir, 'files.json'), 'utf8')),
  )

  const base = opts.registryUrl.replace(/\/$/, '')
  const initRes = await fetch(`${base}/api/registry/publish/init`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${opts.token}`,
    },
    body: JSON.stringify({ manifest, fileManifest }),
  })
  if (!initRes.ok) {
    throw new Error(`publish/init failed: HTTP ${initRes.status} ${await initRes.text()}`)
  }
  const { missingHashes, existingCount } = (await initRes.json()) as {
    missingHashes: string[]
    existingCount: number
  }

  // Build hash -> local path map
  const hashToFile = new Map<string, string>()
  for (const [relPath, entry] of Object.entries(fileManifest.files)) {
    if (!hashToFile.has(entry.sha256)) {
      hashToFile.set(entry.sha256, path.join(pkgDir, ...relPath.split('/')))
    }
  }

  for (const hash of missingHashes) {
    const localFile = hashToFile.get(hash)
    if (!localFile) throw new Error(`Missing local file for blob ${hash}`)
    const bytes = fs.readFileSync(localFile)
    const upRes = await fetch(`${base}/api/registry/blobs/${hash}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/octet-stream',
        authorization: `Bearer ${opts.token}`,
      },
      body: new Uint8Array(bytes),
    })
    if (!upRes.ok) {
      throw new Error(`blob upload ${hash} failed: HTTP ${upRes.status} ${await upRes.text()}`)
    }
  }

  const commitRes = await fetch(`${base}/api/registry/publish/commit`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${opts.token}`,
    },
    body: JSON.stringify({
      manifest,
      fileManifest,
      channel: opts.channel ?? 'stable',
    }),
  })
  if (!commitRes.ok) {
    throw new Error(`publish/commit failed: HTTP ${commitRes.status} ${await commitRes.text()}`)
  }
  const commitJson = (await commitRes.json()) as { trust: string }

  return {
    appId: manifest.appId,
    version: manifest.version,
    trust: commitJson.trust,
    totalBlobs: missingHashes.length + existingCount,
    uploadedBlobs: missingHashes.length,
    reusedBlobs: existingCount,
  }
}

export async function verifyPackage(opts: {
  appId: string
  registryUrl: string
}): Promise<{
  appId: string
  version: string
  trust: string
  verifiedFiles: number
}> {
  const base = opts.registryUrl.replace(/\/$/, '')
  const [keyRes, crlRes, pkgRes] = await Promise.all([
    fetch(`${base}/api/registry/public-key`),
    fetch(`${base}/api/registry/crl`),
    fetch(`${base}/api/registry/apps/${encodeURIComponent(opts.appId)}/latest`),
  ])
  if (!keyRes.ok || !crlRes.ok || !pkgRes.ok) {
    throw new Error(`Registry fetch failed (${keyRes.status}/${crlRes.status}/${pkgRes.status})`)
  }
  const { publicKeyPem } = (await keyRes.json()) as { publicKeyPem: string }
  const crlEnv = SignedEnvelopeSchema.parse(await crlRes.json())
  if (!verifyEnvelope(crlEnv, publicKeyPem)) {
    throw new Error('CRL Ed25519 signature invalid')
  }
  const crl = RevocationListSchema.parse(crlEnv.payload)

  const pkgEnv = SignedEnvelopeSchema.parse(await pkgRes.json())
  if (!verifyEnvelope(pkgEnv, publicKeyPem)) {
    throw new Error('Package Ed25519 signature invalid')
  }
  const payload = SignedPayloadSchema.parse(pkgEnv.payload)
  if (crl.revokedAppIds.includes(payload.manifest.appId)) {
    throw new Error(`App ${payload.manifest.appId} is revoked`)
  }

  let verifiedFiles = 0
  for (const [relPath, entry] of Object.entries(payload.fileManifest.files)) {
    const blobRes = await fetch(`${base}/api/registry/blobs/${entry.sha256}`)
    if (!blobRes.ok) {
      throw new Error(`Missing blob ${entry.sha256} for ${relPath}`)
    }
    const buf = Buffer.from(await blobRes.arrayBuffer())
    if (sha256Hex(buf) !== entry.sha256) {
      throw new Error(`SHA-256 mismatch for ${relPath}`)
    }
    verifiedFiles++
  }

  return {
    appId: payload.manifest.appId,
    version: payload.manifest.version,
    trust: payload.trust,
    verifiedFiles,
  }
}

export function packStandalone(opts: {
  pkgDir: string
  templateDir: string
  outDir: string
}): { outDir: string; appId: string; version: string } {
  const pkgDir = path.resolve(opts.pkgDir)
  const templateDir = path.resolve(opts.templateDir)
  const outDir = path.resolve(opts.outDir)

  const manifest: AppManifest = AppManifestSchema.parse(
    JSON.parse(fs.readFileSync(path.join(pkgDir, 'manifest.json'), 'utf8')),
  )
  const fileManifest: FileManifest = FileManifestSchema.parse(
    JSON.parse(fs.readFileSync(path.join(pkgDir, 'files.json'), 'utf8')),
  )

  fs.rmSync(outDir, { recursive: true, force: true })
  fs.cpSync(templateDir, outDir, { recursive: true })
  const embeddedPkgDir = path.join(outDir, 'resources', 'okpkg')
  fs.cpSync(pkgDir, embeddedPkgDir, { recursive: true })
  fs.writeFileSync(
    path.join(outDir, 'resources', 'standalone-app.json'),
    JSON.stringify(
      {
        appId: manifest.appId,
        name: manifest.name,
        version: manifest.version,
        filesCount: Object.keys(fileManifest.files).length,
      },
      null,
      2,
    ),
  )

  return { outDir, appId: manifest.appId, version: manifest.version }
}
