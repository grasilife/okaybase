import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  AppManifestSchema,
  FileManifestSchema,
  OkayError,
  OkayErrorCode,
  RevocationListSchema,
  SignedEnvelopeSchema,
  SignedPayloadSchema,
  type AppManifest,
  type FileManifest,
  type RevocationList,
  type SignedEnvelope,
  type SignedPackagePayload,
  type TrustTier,
} from '@okaybase/protocol'
import { sha256Hex, verifyEnvelope } from '@okaybase/protocol/crypto'
import type { CasStore } from './cas.js'

export interface InstalledAppState {
  appId: string
  currentVersion: string
  history: string[]
  trust: TrustTier
  updatedAt: string
}

export interface InstallResult {
  appId: string
  version: string
  trust: TrustTier
  totalFiles: number
  downloadedBlobs: number
  reusedBlobs: number
  installDir: string
}

export interface RegistryClient {
  getPublicKey(): Promise<{ keyId: string; publicKeyPem: string }>
  getCrl(): Promise<SignedEnvelope<RevocationList>>
  getLatestRelease(appId: string): Promise<SignedEnvelope<SignedPackagePayload>>
  downloadBlob(sha256: string): Promise<Buffer>
}

export class PackageManager {
  readonly appsDir: string
  private readonly crlPath: string
  private readonly cas: CasStore

  constructor(rootDir: string, cas: CasStore) {
    this.cas = cas
    this.appsDir = path.join(rootDir, 'apps')
    fs.mkdirSync(this.appsDir, { recursive: true })
    const stateDir = path.join(rootDir, 'state')
    fs.mkdirSync(stateDir, { recursive: true })
    this.crlPath = path.join(stateDir, 'crl.json')
  }

  private getStatePath(appId: string): string {
    return path.join(this.appsDir, appId, 'current.json')
  }

  getVersionDir(appId: string, version: string): string {
    return path.join(this.appsDir, appId, 'versions', version)
  }

  saveCrl(crl: RevocationList): void {
    const tmp = `${this.crlPath}.tmp-${randomUUID()}`
    fs.writeFileSync(tmp, JSON.stringify(crl, null, 2), 'utf8')
    fs.renameSync(tmp, this.crlPath)
  }

  loadCrl(): RevocationList {
    if (!fs.existsSync(this.crlPath)) {
      return { issuedAt: new Date(0).toISOString(), revokedAppIds: [], revokedVersions: [] }
    }
    try {
      return RevocationListSchema.parse(JSON.parse(fs.readFileSync(this.crlPath, 'utf8')))
    } catch {
      return { issuedAt: new Date(0).toISOString(), revokedAppIds: [], revokedVersions: [] }
    }
  }

  assertNotRevoked(appId: string, version: string, crl?: RevocationList): void {
    const activeCrl = crl ?? this.loadCrl()
    if (activeCrl.revokedAppIds.includes(appId)) {
      throw new OkayError(
        OkayErrorCode.PACKAGE_REVOKED,
        `App "${appId}" has been revoked by platform security policy`,
      )
    }
    const verEntry = activeCrl.revokedVersions.find(
      (v) => v.appId === appId && v.version === version,
    )
    if (verEntry) {
      throw new OkayError(
        OkayErrorCode.PACKAGE_REVOKED,
        `App "${appId}@${version}" has been revoked${verEntry.reason ? `: ${verEntry.reason}` : ''}`,
      )
    }
  }

  computeMissingBlobs(fileManifest: FileManifest): {
    missingHashes: string[]
    reusedHashes: string[]
  } {
    const seen = new Set<string>()
    const missingHashes: string[] = []
    const reusedHashes: string[] = []
    for (const entry of Object.values(fileManifest.files)) {
      if (seen.has(entry.sha256)) continue
      seen.add(entry.sha256)
      if (this.cas.has(entry.sha256)) {
        reusedHashes.push(entry.sha256)
      } else {
        missingHashes.push(entry.sha256)
      }
    }
    return { missingHashes, reusedHashes }
  }

  private writeCurrentState(state: InstalledAppState): void {
    const statePath = this.getStatePath(state.appId)
    fs.mkdirSync(path.dirname(statePath), { recursive: true })
    const tmp = `${statePath}.tmp-${randomUUID()}`
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
    fs.renameSync(tmp, statePath)
  }

  private readCurrentState(appId: string): InstalledAppState | null {
    const statePath = this.getStatePath(appId)
    if (!fs.existsSync(statePath)) return null
    return JSON.parse(fs.readFileSync(statePath, 'utf8')) as InstalledAppState
  }

  private materializeVersion(
    appId: string,
    version: string,
    manifest: AppManifest,
    fileManifest: FileManifest,
    trust: TrustTier,
  ): string {
    const versionDir = this.getVersionDir(appId, version)
    fs.rmSync(versionDir, { recursive: true, force: true })
    fs.mkdirSync(versionDir, { recursive: true })

    for (const [relPath, entry] of Object.entries(fileManifest.files)) {
      const normalized = path.posix.normalize(relPath)
      if (normalized.startsWith('..') || path.isAbsolute(normalized)) {
        throw new OkayError(
          OkayErrorCode.INVALID_MANIFEST,
          `Unsafe relative file path in package: ${relPath}`,
        )
      }
      const destFile = path.join(versionDir, ...normalized.split('/'))
      this.cas.materializeToFile(entry.sha256, destFile)
    }

    fs.writeFileSync(path.join(versionDir, 'manifest.json'), JSON.stringify(manifest, null, 2))
    fs.writeFileSync(path.join(versionDir, 'files.json'), JSON.stringify(fileManifest, null, 2))

    const prev = this.readCurrentState(appId)
    const history = prev
      ? [...prev.history.filter((v) => v !== version), version]
      : [version]

    this.writeCurrentState({
      appId,
      currentVersion: version,
      history,
      trust,
      updatedAt: new Date().toISOString(),
    })

    return versionDir
  }

  async installFromRegistry(appId: string, client: RegistryClient): Promise<InstallResult> {
    const [{ publicKeyPem }, crlEnvelope, pkgEnvelope] = await Promise.all([
      client.getPublicKey(),
      client.getCrl(),
      client.getLatestRelease(appId),
    ])

    // Verify CRL signature first
    const parsedCrlEnv = SignedEnvelopeSchema.parse(crlEnvelope)
    if (!verifyEnvelope(parsedCrlEnv, publicKeyPem)) {
      throw new OkayError(OkayErrorCode.INVALID_SIGNATURE, 'CRL signature verification failed')
    }
    const crl = RevocationListSchema.parse(parsedCrlEnv.payload)
    this.saveCrl(crl)

    // Verify Package signature
    const parsedPkgEnv = SignedEnvelopeSchema.parse(pkgEnvelope)
    if (!verifyEnvelope(parsedPkgEnv, publicKeyPem)) {
      throw new OkayError(
        OkayErrorCode.INVALID_SIGNATURE,
        `Package signature verification failed for "${appId}"`,
      )
    }

    const payload = SignedPayloadSchema.parse(parsedPkgEnv.payload)
    if (payload.manifest.appId !== appId) {
      throw new OkayError(
        OkayErrorCode.INVALID_MANIFEST,
        `Package appId mismatch: expected ${appId}, got ${payload.manifest.appId}`,
      )
    }

    this.assertNotRevoked(payload.manifest.appId, payload.manifest.version, crl)

    const { missingHashes, reusedHashes } = this.computeMissingBlobs(payload.fileManifest)
    for (const hash of missingHashes) {
      const buf = await client.downloadBlob(hash)
      this.cas.put(buf, hash)
    }

    const installDir = this.materializeVersion(
      payload.manifest.appId,
      payload.manifest.version,
      payload.manifest,
      payload.fileManifest,
      payload.trust,
    )

    return {
      appId: payload.manifest.appId,
      version: payload.manifest.version,
      trust: payload.trust,
      totalFiles: Object.keys(payload.fileManifest.files).length,
      downloadedBlobs: missingHashes.length,
      reusedBlobs: reusedHashes.length,
      installDir,
    }
  }

  installFromLocalDir(pkgDir: string, trust: TrustTier = 'local-dev'): InstallResult {
    const manifestPath = path.join(pkgDir, 'manifest.json')
    const filesPath = path.join(pkgDir, 'files.json')
    if (!fs.existsSync(manifestPath)) {
      throw new OkayError(OkayErrorCode.INVALID_MANIFEST, `Missing manifest.json in ${pkgDir}`)
    }
    const manifest = AppManifestSchema.parse(JSON.parse(fs.readFileSync(manifestPath, 'utf8')))
    this.assertNotRevoked(manifest.appId, manifest.version)

    let fileManifest: FileManifest
    if (fs.existsSync(filesPath)) {
      fileManifest = FileManifestSchema.parse(JSON.parse(fs.readFileSync(filesPath, 'utf8')))
    } else {
      fileManifest = { files: {} }
      const walk = (dir: string, relBase: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.name === 'manifest.json' || entry.name === 'files.json') continue
          const full = path.join(dir, entry.name)
          const rel = relBase ? `${relBase}/${entry.name}` : entry.name
          if (entry.isDirectory()) {
            walk(full, rel)
          } else if (entry.isFile()) {
            const buf = fs.readFileSync(full)
            fileManifest.files[rel] = { sha256: sha256Hex(buf), size: buf.length }
          }
        }
      }
      walk(pkgDir, '')
    }

    let downloadedBlobs = 0
    let reusedBlobs = 0
    for (const [relPath, entry] of Object.entries(fileManifest.files)) {
      const srcFile = path.join(pkgDir, ...relPath.split('/'))
      const buf = fs.readFileSync(srcFile)
      if (this.cas.has(entry.sha256)) {
        reusedBlobs++
      } else {
        this.cas.put(buf, entry.sha256)
        downloadedBlobs++
      }
    }

    const installDir = this.materializeVersion(
      manifest.appId,
      manifest.version,
      manifest,
      fileManifest,
      trust,
    )

    return {
      appId: manifest.appId,
      version: manifest.version,
      trust,
      totalFiles: Object.keys(fileManifest.files).length,
      downloadedBlobs,
      reusedBlobs,
      installDir,
    }
  }

  rollback(appId: string, targetVersion?: string): InstalledAppState {
    const state = this.readCurrentState(appId)
    if (!state) {
      throw new OkayError(OkayErrorCode.PACKAGE_NOT_INSTALLED, `App "${appId}" is not installed`)
    }
    const candidates = state.history.filter((v) => v !== state.currentVersion)
    const nextVersion = targetVersion ?? candidates[candidates.length - 1]
    if (!nextVersion || !fs.existsSync(this.getVersionDir(appId, nextVersion))) {
      throw new OkayError(
        OkayErrorCode.NOT_FOUND,
        `No rollback target version available for "${appId}"`,
      )
    }
    this.assertNotRevoked(appId, nextVersion)
    const updated: InstalledAppState = {
      ...state,
      currentVersion: nextVersion,
      updatedAt: new Date().toISOString(),
    }
    this.writeCurrentState(updated)
    return updated
  }

  uninstall(appId: string): void {
    fs.rmSync(path.join(this.appsDir, appId), { recursive: true, force: true })
  }

  listInstalled(): Array<InstalledAppState & { manifest: AppManifest; installDir: string }> {
    if (!fs.existsSync(this.appsDir)) return []
    const result: Array<InstalledAppState & { manifest: AppManifest; installDir: string }> = []
    for (const appId of fs.readdirSync(this.appsDir)) {
      const state = this.readCurrentState(appId)
      if (!state) continue
      const installDir = this.getVersionDir(appId, state.currentVersion)
      const manifestPath = path.join(installDir, 'manifest.json')
      if (!fs.existsSync(manifestPath)) continue
      const manifest = AppManifestSchema.parse(JSON.parse(fs.readFileSync(manifestPath, 'utf8')))
      result.push({ ...state, manifest, installDir })
    }
    return result
  }

  getActivePackage(appId: string): {
    state: InstalledAppState
    manifest: AppManifest
    fileManifest: FileManifest
    installDir: string
  } {
    const state = this.readCurrentState(appId)
    if (!state) {
      throw new OkayError(OkayErrorCode.PACKAGE_NOT_INSTALLED, `App "${appId}" is not installed`)
    }
    this.assertNotRevoked(appId, state.currentVersion)

    const installDir = this.getVersionDir(appId, state.currentVersion)
    const manifestPath = path.join(installDir, 'manifest.json')
    const filesPath = path.join(installDir, 'files.json')
    if (!fs.existsSync(manifestPath) || !fs.existsSync(filesPath)) {
      throw new OkayError(
        OkayErrorCode.PACKAGE_NOT_INSTALLED,
        `Active version ${state.currentVersion} missing on disk for "${appId}"`,
      )
    }
    const manifest = AppManifestSchema.parse(JSON.parse(fs.readFileSync(manifestPath, 'utf8')))
    const fileManifest = FileManifestSchema.parse(JSON.parse(fs.readFileSync(filesPath, 'utf8')))
    return { state, manifest, fileManifest, installDir }
  }

  collectReferencedHashes(): Set<string> {
    const hashes = new Set<string>()
    for (const app of this.listInstalled()) {
      for (const ver of app.history) {
        const filesPath = path.join(this.getVersionDir(app.appId, ver), 'files.json')
        if (!fs.existsSync(filesPath)) continue
        try {
          const fm = FileManifestSchema.parse(JSON.parse(fs.readFileSync(filesPath, 'utf8')))
          for (const entry of Object.values(fm.files)) {
            hashes.add(entry.sha256)
          }
        } catch {
          // skip
        }
      }
    }
    return hashes
  }
}
