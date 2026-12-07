import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  OkayErrorCode,
  type AppManifest,
  type FileManifest,
  type RevocationList,
  type SignedPackagePayload,
} from '@okaybase/protocol'
import { generateEd25519KeyPair, sha256Hex, signEnvelope } from '@okaybase/protocol/crypto'
import { OkayRuntime } from '../src/runtime.js'
import type { RegistryClient } from '../src/package-manager.js'

const tempDirs: string[] = []
function makeTempDir(prefix = 'okaybase-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('@okaybase/runtime-core', () => {
  it('stores blobs in CAS with integrity verification and GC', () => {
    const root = makeTempDir()
    const runtime = new OkayRuntime({ rootDir: root, inMemoryDb: true })
    const h1 = runtime.cas.put(Buffer.from('hello world'))
    const h2 = runtime.cas.put(Buffer.from('orphan blob'))

    expect(runtime.cas.has(h1)).toBe(true)
    expect(runtime.cas.get(h1).toString('utf8')).toBe('hello world')
    expect(() => runtime.cas.put(Buffer.from('tamper'), h1)).toThrow()

    const gcRes = runtime.cas.gc(new Set([h1]))
    expect(gcRes.removedBlobs).toBe(1)
    expect(runtime.cas.has(h1)).toBe(true)
    expect(runtime.cas.has(h2)).toBe(false)
  })

  it('blocks path traversal and symlink escapes outside authorized workspace', () => {
    const root = makeTempDir()
    const workspace = makeTempDir('okaybase-ws-')
    const outside = makeTempDir('okaybase-outside-')
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'top-secret')

    const runtime = new OkayRuntime({ rootDir: root, inMemoryDb: true })
    runtime.permissions.grantWorkspace('demo-app', workspace)

    const okPath = runtime.permissions.resolveWorkspacePath('demo-app', 'sub/output.txt')
    expect(okPath.startsWith(fs.realpathSync(workspace))).toBe(true)

    expect(() =>
      runtime.permissions.resolveWorkspacePath('demo-app', '../escape.txt'),
    ).toThrow(/outside authorized workspace/i)

    // Symlink inside workspace pointing outside
    const linkPath = path.join(workspace, 'escape-link')
    fs.symlinkSync(outside, linkPath)
    expect(() =>
      runtime.permissions.resolveWorkspacePath('demo-app', 'escape-link/secret.txt'),
    ).toThrow(/outside authorized workspace/i)
  })

  it('installs signed packages with diff OTA, rollback, and CRL revocation', async () => {
    const root = makeTempDir()
    const runtime = new OkayRuntime({ rootDir: root, inMemoryDb: true })
    const keys = generateEd25519KeyPair('k1')

    const blobs = new Map<string, Buffer>()
    const mkPkg = (version: string, uiHtml: string): SignedPackagePayload => {
      const uiBuf = Buffer.from(uiHtml)
      const localBuf = Buffer.from(`export const ping = { handler: async () => "${version}" }`)
      const uiHash = sha256Hex(uiBuf)
      const localHash = sha256Hex(localBuf)
      blobs.set(uiHash, uiBuf)
      blobs.set(localHash, localBuf)

      const manifest: AppManifest = {
        schemaVersion: 1,
        appId: 'ota-test-app',
        name: 'OTA Test App',
        version,
        description: '',
        entryUi: 'ui/index.html',
        entryLocal: 'local/handlers.mjs',
        permissions: [],
        runtimes: {},
        localFns: [{ name: 'ping', permissions: [], webFallback: 'desktop-required' }],
      }
      const fileManifest: FileManifest = {
        files: {
          'ui/index.html': { sha256: uiHash, size: uiBuf.length },
          'local/handlers.mjs': { sha256: localHash, size: localBuf.length },
        },
      }
      return {
        manifest,
        fileManifest,
        trust: 'verified',
        publishedAt: new Date().toISOString(),
        publisherId: 'pub-1',
      }
    }

    let currentPkg = mkPkg('1.0.0', '<h1>v1</h1>')
    let crl: RevocationList = {
      issuedAt: new Date().toISOString(),
      revokedAppIds: [],
      revokedVersions: [],
    }
    const client: RegistryClient = {
      getPublicKey: async () => ({ keyId: keys.keyId, publicKeyPem: keys.publicKeyPem }),
      getCrl: async () => signEnvelope(crl, keys.privateKeyPem, keys.keyId),
      getLatestRelease: async () => signEnvelope(currentPkg, keys.privateKeyPem, keys.keyId),
      downloadBlob: async (hash) => blobs.get(hash)!,
    }

    const r1 = await runtime.packages.installFromRegistry('ota-test-app', client)
    expect(r1.downloadedBlobs).toBe(2)
    expect(r1.reusedBlobs).toBe(0)

    // Upgrade 1.0.1 keeping local/handlers.mjs unchanged -> only ui/index.html downloaded
    currentPkg = {
      ...mkPkg('1.0.1', '<h1>v2</h1>'),
      fileManifest: {
        files: {
          'ui/index.html': {
            sha256: sha256Hex(Buffer.from('<h1>v2</h1>')),
            size: Buffer.from('<h1>v2</h1>').length,
          },
          'local/handlers.mjs': currentPkg.fileManifest.files['local/handlers.mjs']!,
        },
      },
    }
    const r2 = await runtime.packages.installFromRegistry('ota-test-app', client)
    expect(r2.downloadedBlobs).toBe(1)
    expect(r2.reusedBlobs).toBe(1)

    // Rollback to 1.0.0
    const rolled = runtime.packages.rollback('ota-test-app', '1.0.0')
    expect(rolled.currentVersion).toBe('1.0.0')

    // Revoke 1.0.0 via CRL and assert getActivePackage rejects when active is 1.0.0
    crl = {
      issuedAt: new Date().toISOString(),
      revokedAppIds: [],
      revokedVersions: [{ appId: 'ota-test-app', version: '1.0.0', reason: 'CVE test' }],
    }
    runtime.packages.saveCrl(crl)
    expect(() => runtime.packages.getActivePackage('ota-test-app')).toThrow(/revoked/i)

    // Also revoke 1.0.1 and assert installFromRegistry rejects
    crl = {
      issuedAt: new Date().toISOString(),
      revokedAppIds: [],
      revokedVersions: [
        { appId: 'ota-test-app', version: '1.0.0', reason: 'CVE test' },
        { appId: 'ota-test-app', version: '1.0.1', reason: 'CVE test' },
      ],
    }
    await expect(runtime.packages.installFromRegistry('ota-test-app', client)).rejects.toMatchObject(
      { code: OkayErrorCode.PACKAGE_REVOKED },
    )
  })

  it('executes REAL ffmpeg media generation and REAL uv isolated Python venv', async () => {
    const root = makeTempDir()
    const ws = makeTempDir('okaybase-media-ws-')
    const runtime = new OkayRuntime({ rootDir: root, inMemoryDb: true })

    // Test real FFmpeg: generate 0.5s sine wav
    const wavPath = path.join(ws, 'tone.wav')
    const progressEvents: number[] = []
    const ffRes = await runtime.toolchains.runFfmpeg(
      ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.5', wavPath],
      {
        cwd: ws,
        durationSec: 0.5,
        onProgress: (pct) => progressEvents.push(pct),
      },
    )
    expect(ffRes.exitCode).toBe(0)
    expect(fs.existsSync(wavPath)).toBe(true)
    expect(fs.statSync(wavPath).size).toBeGreaterThan(1000)
    expect(progressEvents.at(-1)).toBe(100)

    // Test real uv + isolated Python venv
    const venvInfo = await runtime.toolchains.ensurePythonVenv('py-demo-app')
    expect(fs.existsSync(venvInfo.pythonPath)).toBe(true)

    const pyRes = await runtime.toolchains.runPython('py-demo-app', {
      code: 'import sys, json; print(json.dumps({"prefix": sys.prefix, "sum": 19 + 23}))',
    })
    expect(pyRes.exitCode).toBe(0)
    const parsed = JSON.parse(pyRes.stdout.trim()) as { prefix: string; sum: number }
    expect(parsed.sum).toBe(42)
    expect(parsed.prefix).toContain('py-demo-app')

    await runtime.close()
  })

  it('supports offline PGlite sync DB mutations and LocalMcpServer Bearer auth', async () => {
    const root = makeTempDir()
    const runtime = new OkayRuntime({ rootDir: root, inMemoryDb: true })

    // Offline PGlite
    const db = runtime.getSyncDb('sync-test-app')
    await db.upsert('projects', 'p1', { title: 'Offline Project', status: 'draft' })
    const item = await db.get('projects', 'p1')
    expect(item?.data).toEqual({ title: 'Offline Project', status: 'draft' })
    const pending = await db.getPendingMutations()
    expect(pending.length).toBe(1)
    expect(pending[0]?.recordId).toBe('p1')

    // Local MCP HTTP server
    runtime.mcp.registerTool({
      name: 'demo_ping',
      description: 'Ping test tool',
      inputSchema: { type: 'object', properties: { msg: { type: 'string' } } },
      handler: async (args) => ({ pong: args.msg ?? 'ok' }),
    })
    const port = await runtime.mcp.start(0)

    const unauth = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    expect(unauth.status).toBe(401)

    const authed = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${runtime.mcp.token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'demo_ping', arguments: { msg: 'hello' } },
      }),
    })
    expect(authed.status).toBe(200)
    const mcpJson = (await authed.json()) as {
      result: { content: Array<{ text: string }> }
    }
    expect(JSON.parse(mcpJson.result.content[0]!.text)).toEqual({ pong: 'hello' })

    await runtime.close()
  })

  it('isolates LocalSyncDb, permissions, workspaces, and BYOK secrets across Chrome-style user profiles', async () => {
    const root = makeTempDir()
    const wsAlice = makeTempDir('okaybase-ws-alice-')
    const runtime = new OkayRuntime({ rootDir: root, profileId: 'usr_alice', inMemoryDb: false })

    await runtime.ai.setPlatformToken('tok-alice')
    await runtime.ai.setByokKey('openai', 'sk-alice')
    runtime.permissions.grantPermission('demo-app', 'fs:workspace')
    runtime.permissions.grantWorkspace('demo-app', wsAlice)
    await runtime.getSyncDb('demo-app').upsert('notes', 'n1', { text: 'Alice private note' })

    expect(await runtime.ai.getPlatformToken()).toBe('tok-alice')
    expect(await runtime.ai.hasByokKey('openai')).toBe(true)

    // Switch to User B (Chrome-style profile separation)
    const switchToBob = await runtime.switchProfile('usr_bob')
    expect(switchToBob).toEqual({ profileId: 'usr_bob', changed: true })
    expect(await runtime.ai.getPlatformToken()).toBeNull()
    expect(await runtime.ai.hasByokKey('openai')).toBe(false)
    expect(runtime.permissions.listGrants('demo-app')).toEqual({ permissions: [], workspaces: [] })
    expect(await runtime.getSyncDb('demo-app').get('notes', 'n1')).toBeNull()
    expect(await runtime.getSyncDb('demo-app').getPendingMutations()).toHaveLength(0)

    await runtime.ai.setPlatformToken('tok-bob')
    await runtime.getSyncDb('demo-app').upsert('notes', 'n1', { text: 'Bob private note' })

    // Switch back to User A and verify intact persistence
    const switchToAlice = await runtime.switchProfile('usr_alice')
    expect(switchToAlice).toEqual({ profileId: 'usr_alice', changed: true })
    expect(await runtime.ai.getPlatformToken()).toBe('tok-alice')
    expect(await runtime.ai.hasByokKey('openai')).toBe(true)
    expect(runtime.permissions.listGrants('demo-app').permissions).toContain('fs:workspace')
    expect((await runtime.getSyncDb('demo-app').get('notes', 'n1'))?.data).toEqual({
      text: 'Alice private note',
    })

    await runtime.close()
  })
})
