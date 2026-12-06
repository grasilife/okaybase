import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import {
  OkayErrorCode,
  RevocationListSchema,
  SignedEnvelopeSchema,
  type AppManifest,
  type RevocationList,
  type SignedEnvelope,
  type SignedPackagePayload,
} from '@okaybase/protocol'
import { sha256Hex } from '@okaybase/protocol/crypto'
import { LocalSyncDb, OkayRuntime, type RegistryClient } from '@okaybase/runtime-core'
import { initApp, packStandalone, publishPackage, verifyPackage } from '@okaybase/cli'
import { createCloudApp } from '../../apps/cloud/src/app.js'

const tempDirs: string[] = []
function makeTempDir(prefix = 'okaybase-e2e-'): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(d)
  return d
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

function makeHttpRegistryClient(baseUrl: string): RegistryClient {
  const base = baseUrl.replace(/\/$/, '')
  return {
    async getPublicKey() {
      const r = await fetch(`${base}/api/registry/public-key`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return (await r.json()) as { keyId: string; publicKeyPem: string }
    },
    async getCrl() {
      const r = await fetch(`${base}/api/registry/crl`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return SignedEnvelopeSchema.parse(await r.json()) as SignedEnvelope<RevocationList>
    },
    async getLatestRelease(appId) {
      const r = await fetch(`${base}/api/registry/apps/${encodeURIComponent(appId)}/latest`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return SignedEnvelopeSchema.parse(await r.json()) as SignedEnvelope<SignedPackagePayload>
    },
    async downloadBlob(hash) {
      const r = await fetch(`${base}/api/registry/blobs/${hash}`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return Buffer.from(await r.arrayBuffer())
    },
  }
}

describe('OkayBase End-to-End Platform Lifecycle', () => {
  it('executes full Server + Web + Desktop pipeline with real FFmpeg, uv Python, AI SSE, Sync, Diff OTA, Rollback, CRL, and Standalone Pack', async () => {
    const cloudDir = makeTempDir('okaybase-e2e-cloud-')
    const runtimeDir = makeTempDir('okaybase-e2e-rt-')
    const wsDir = makeTempDir('okaybase-e2e-ws-')

    const cloud = await createCloudApp({ dataDir: cloudDir, inMemory: true })
    const server = await cloud.listenNode(0)
    const runtime = new OkayRuntime({
      rootDir: runtimeDir,
      cloudUrl: server.url,
      inMemoryDb: true,
      confirmPermission: async () => true,
    })

    try {
      // 1. Register + RFC 8252 desktop code exchange + app-scoped token
      const regRes = await fetch(`${server.url}/api/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'e2e@okaybase.ai',
          password: 'password123',
          name: 'E2E Builder',
        }),
      })
      expect(regRes.status).toBe(201)
      const { accessToken: devToken } = (await regRes.json()) as { accessToken: string }

      const authz = (await (
        await fetch(`${server.url}/api/desktop/authorize`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${devToken}`,
          },
          body: JSON.stringify({
            redirect: 'http://127.0.0.1:49999/callback',
            state: 'e2e-state-99999',
          }),
        })
      ).json()) as { code: string }

      const desktopSession = (await (
        await fetch(`${server.url}/api/desktop/exchange`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: authz.code, deviceId: 'mac-e2e' }),
        })
      ).json()) as { accessToken: string }

      const { token: appToken } = (await (
        await fetch(`${server.url}/api/desktop/app-token`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${desktopSession.accessToken}`,
          },
          body: JSON.stringify({ appId: 'media-ai-studio', deviceId: 'mac-e2e' }),
        })
      ).json()) as { token: string }

      await runtime.ai.setPlatformToken(appToken)

      // 2. Publish built demo-app v1.0.0 to Cloud Registry & verify signature
      const demoOkpkg = path.resolve(process.cwd(), 'apps/demo-app/dist-okpkg')
      const pub1 = await publishPackage({
        pkgDir: demoOkpkg,
        registryUrl: server.url,
        token: devToken,
      })
      expect(pub1.appId).toBe('media-ai-studio')
      expect(pub1.version).toBe('1.0.0')
      expect(pub1.uploadedBlobs).toBe(pub1.totalBlobs)

      const verified = await verifyPackage({
        appId: 'media-ai-studio',
        registryUrl: server.url,
      })
      expect(verified.version).toBe('1.0.0')
      expect(verified.verifiedFiles).toBeGreaterThanOrEqual(2)

      // 3. Install into OkayRuntime & grant workspace
      const registryClient = makeHttpRegistryClient(server.url)
      const inst1 = await runtime.packages.installFromRegistry('media-ai-studio', registryClient)
      expect(inst1.version).toBe('1.0.0')
      runtime.permissions.grantWorkspace('media-ai-studio', wsDir)

      // 4. Invoke REAL FFmpeg local function inside installed .okpkg
      const ffProgress: number[] = []
      const ffOut = (await runtime.invokeLocalFn(
        'media-ai-studio',
        'generateAndProbeSample',
        { fileName: 'e2e-tone.wav', frequency: 523 },
        { onProgress: (p) => ffProgress.push(p) },
      )) as { fileName: string; mediaUrl: string; sizeBytes: number; ffmpegExit: number }

      expect(ffOut.ffmpegExit).toBe(0)
      expect(ffOut.sizeBytes).toBeGreaterThan(1000)
      expect(ffOut.mediaUrl).toContain('okayapp-media://media-ai-studio/file?path=')
      expect(ffProgress.at(-1)).toBe(100)

      // 5. Invoke REAL isolated uv Python local function inside installed .okpkg
      const pyOut = (await runtime.invokeLocalFn('media-ai-studio', 'analyzeWithPython', {
        note: 'Unified Server Web Desktop AI',
      })) as { pythonPrefix: string; wordCount: number; workspaceFiles: string[] }

      expect(pyOut.wordCount).toBe(5)
      expect(pyOut.pythonPrefix).toContain('media-ai-studio')
      expect(pyOut.workspaceFiles).toContain('e2e-tone.wav')

      // 6. Invoke streaming AI chat through Cloud Gateway & check credit deduction + circuit breaker
      let streamed = ''
      const aiRes = await runtime.ai.chatStream(
        {
          model: 'okay/demo-llm',
          messages: [{ role: 'user', content: 'Summarize media-ai-studio workflow' }],
          stream: true,
          maxTokens: 256,
          temperature: 0.7,
        },
        (chunk) => {
          streamed += chunk.deltaText
        },
      )
      expect(aiRes.provider).toBe('platform')
      expect(streamed).toContain('[OkayBase AI]')
      expect(aiRes.usage.creditsCharged).toBeGreaterThan(0)

      // Circuit breaker enforcement
      runtime.ai.setBudget({ maxCreditsPerTask: 1, maxCreditsPerDay: 1 })
      await expect(
        runtime.ai.chatStream(
          {
            model: 'okay/demo-llm',
            messages: [{ role: 'user', content: 'Over budget' }],
            stream: true,
            maxTokens: 256,
            temperature: 0.7,
          },
          () => {},
        ),
      ).rejects.toMatchObject({ code: OkayErrorCode.BUDGET_EXCEEDED })

      // 7. Cross-client PGlite sync (Client A Desktop -> Cloud -> Client B Web)
      const clientA = runtime.getSyncDb('media-ai-studio')
      await clientA.upsert('projects', 'sync-proj-1', { title: 'Cross-Device Cut', fps: 60 })
      const pushRes = await clientA.push(server.url, appToken)
      expect(pushRes.pushed).toBe(1)

      const clientB = new LocalSyncDb({ appId: 'media-ai-studio', dataDir: 'memory://' })
      const pullRes = await clientB.pull(server.url, devToken)
      expect(pullRes.applied).toBe(1)
      const syncedRec = await clientB.get('projects', 'sync-proj-1')
      expect(syncedRec?.data).toEqual({ title: 'Cross-Device Cut', fps: 60 })
      await clientB.close()

      // 8. Differential OTA: bump v1.0.1 changing ONLY ui/index.html
      const pkgV2Dir = makeTempDir('okaybase-e2e-v2-')
      fs.cpSync(demoOkpkg, pkgV2Dir, { recursive: true })
      const m2 = JSON.parse(
        fs.readFileSync(path.join(pkgV2Dir, 'manifest.json'), 'utf8'),
      ) as AppManifest
      m2.version = '1.0.1'
      fs.writeFileSync(path.join(pkgV2Dir, 'manifest.json'), JSON.stringify(m2, null, 2))

      const newHtml = Buffer.from('<!doctype html><html><body><h1>v1.0.1 OTA</h1></body></html>')
      fs.writeFileSync(path.join(pkgV2Dir, 'ui', 'index.html'), newHtml)
      const f2 = JSON.parse(fs.readFileSync(path.join(pkgV2Dir, 'files.json'), 'utf8')) as {
        files: Record<string, { sha256: string; size: number }>
      }
      f2.files['ui/index.html'] = { sha256: sha256Hex(newHtml), size: newHtml.length }
      fs.writeFileSync(path.join(pkgV2Dir, 'files.json'), JSON.stringify(f2, null, 2))

      const pub2 = await publishPackage({
        pkgDir: pkgV2Dir,
        registryUrl: server.url,
        token: devToken,
      })
      expect(pub2.uploadedBlobs).toBe(1)
      expect(pub2.reusedBlobs).toBeGreaterThanOrEqual(2)

      const inst2 = await runtime.packages.installFromRegistry('media-ai-studio', registryClient)
      expect(inst2.version).toBe('1.0.1')
      expect(inst2.downloadedBlobs).toBe(1)
      expect(inst2.reusedBlobs).toBeGreaterThanOrEqual(2)

      // Rollback & CRL revocation
      const rolled = runtime.packages.rollback('media-ai-studio', '1.0.0')
      expect(rolled.currentVersion).toBe('1.0.0')

      const revRes = await fetch(`${server.url}/api/registry/revoke`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${devToken}`,
        },
        body: JSON.stringify({ appId: 'media-ai-studio', reason: 'E2E kill-switch test' }),
      })
      expect(revRes.status).toBe(200)

      const crlEnv = SignedEnvelopeSchema.parse(await (await fetch(`${server.url}/api/registry/crl`)).json())
      runtime.packages.saveCrl(RevocationListSchema.parse(crlEnv.payload))
      expect(() => runtime.packages.getActivePackage('media-ai-studio')).toThrow(/revoked/i)

      // 9. CLI initApp & packStandalone template injection
      const initDir = makeTempDir('okaybase-e2e-init-')
      initApp({ targetDir: initDir, appId: 'starter-ai', name: 'Starter AI' })
      expect(fs.existsSync(path.join(initDir, 'okaybase.config.ts'))).toBe(true)

      const fakeTemplate = makeTempDir('okaybase-e2e-tpl-')
      fs.writeFileSync(path.join(fakeTemplate, 'OkayBase.bin'), 'prebuilt-shell')
      const standaloneOut = makeTempDir('okaybase-e2e-standalone-')
      const packed = packStandalone({
        pkgDir: demoOkpkg,
        templateDir: fakeTemplate,
        outDir: standaloneOut,
      })
      expect(packed.appId).toBe('media-ai-studio')
      expect(fs.existsSync(path.join(standaloneOut, 'resources', 'okpkg', 'manifest.json'))).toBe(
        true,
      )
      expect(fs.existsSync(path.join(standaloneOut, 'resources', 'standalone-app.json'))).toBe(true)
    } finally {
      await runtime.close()
      await server.close()
      await cloud.close()
    }
  })

  it('boots @okaybase/cloud cleanly under Bun runtime and responds 200 on /health', async () => {
    const cloudData = makeTempDir('okaybase-bun-cloud-')
    const port = 4390 + Math.floor(Math.random() * 500)
    const child = spawn('bun', ['apps/cloud/src/server.ts'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(port),
        OKAYBASE_CLOUD_DATA_DIR: cloudData,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    try {
      let healthy = false
      for (let i = 0; i < 30; i++) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/health`)
          if (r.ok) {
            healthy = true
            break
          }
        } catch {
          await new Promise((r) => setTimeout(r, 150))
        }
      }
      expect(healthy).toBe(true)
    } finally {
      child.kill('SIGTERM')
    }
  })
})
