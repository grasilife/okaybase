import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { sha256Hex, verifyEnvelope } from '@okaybase/protocol/crypto'
import { createCloudApp } from '../src/app.js'

const tempDirs: string[] = []
function makeTempDir(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'okaybase-cloud-test-'))
  tempDirs.push(d)
  return d
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('@okaybase/cloud', () => {
  it('handles auth + RFC 8252 desktop exchange, dedupe publish, AI SSE + ledger, Stripe idempotency, and Sync', async () => {
    const dir = makeTempDir()
    const cloud = await createCloudApp({ dataDir: dir, inMemory: true })
    const server = await cloud.listenNode(0)

    try {
      // 1. Register user (gets 200 starter credits)
      const regRes = await fetch(`${server.url}/api/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'dev@okaybase.ai',
          password: 'password123',
          name: 'Dev User',
        }),
      })
      expect(regRes.status).toBe(201)
      const regJson = (await regRes.json()) as { accessToken: string; user: { id: string } }

      // 2. RFC 8252 desktop authorize -> exchange -> scoped app-token
      const authzRes = await fetch(`${server.url}/api/desktop/authorize`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${regJson.accessToken}`,
        },
        body: JSON.stringify({
          redirect: 'http://127.0.0.1:54321/callback',
          state: 'state-12345678',
        }),
      })
      expect(authzRes.status).toBe(200)
      const { code } = (await authzRes.json()) as { code: string }

      const exRes = await fetch(`${server.url}/api/desktop/exchange`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, deviceId: 'mac-001' }),
      })
      expect(exRes.status).toBe(200)
      const exJson = (await exRes.json()) as { accessToken: string }

      const appTokenRes = await fetch(`${server.url}/api/desktop/app-token`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${exJson.accessToken}`,
        },
        body: JSON.stringify({ appId: 'demo-app', deviceId: 'mac-001' }),
      })
      expect(appTokenRes.status).toBe(200)
      const { token: appToken } = (await appTokenRes.json()) as { token: string }

      // 3. Registry dedupe publish + Ed25519 signature verification
      const f1 = Buffer.from('<h1>Hello v1</h1>')
      const f2 = Buffer.from('export const fn = () => 1')
      const h1 = sha256Hex(f1)
      const h2 = sha256Hex(f2)

      const manifest = {
        schemaVersion: 1 as const,
        appId: 'demo-app',
        name: 'Demo App',
        version: '1.0.0',
        description: 'Test',
        entryUi: 'ui/index.html',
        entryLocal: 'local/handlers.mjs',
        permissions: ['ai:chat'] as const,
        runtimes: {},
        localFns: [],
      }
      const fileManifest = {
        files: {
          'ui/index.html': { sha256: h1, size: f1.length },
          'local/handlers.mjs': { sha256: h2, size: f2.length },
        },
      }

      const initRes = await fetch(`${server.url}/api/registry/publish/init`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${regJson.accessToken}`,
        },
        body: JSON.stringify({ manifest, fileManifest }),
      })
      expect(initRes.status).toBe(200)
      const initJson = (await initRes.json()) as { missingHashes: string[] }
      expect(initJson.missingHashes).toHaveLength(2)

      for (const [hash, bytes] of [
        [h1, f1],
        [h2, f2],
      ] as const) {
        const upRes = await fetch(`${server.url}/api/registry/blobs/${hash}`, {
          method: 'PUT',
          headers: { authorization: `Bearer ${regJson.accessToken}` },
          body: bytes,
        })
        expect(upRes.status).toBe(200)
      }

      const commitRes = await fetch(`${server.url}/api/registry/publish/commit`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${regJson.accessToken}`,
        },
        body: JSON.stringify({ manifest, fileManifest }),
      })
      expect(commitRes.status).toBe(201)
      const commitJson = (await commitRes.json()) as { envelope: Parameters<typeof verifyEnvelope>[0] }
      expect(verifyEnvelope(commitJson.envelope, cloud.signingKeys.publicKeyPem)).toBe(true)

      // 4. AI Gateway SSE stream + credit reservation/settlement
      const aiRes = await fetch(`${server.url}/api/ai/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${appToken}`,
        },
        body: JSON.stringify({
          model: 'okay/demo-llm',
          messages: [{ role: 'user', content: 'Say hello to OkayBase' }],
          stream: true,
          max_tokens: 128,
        }),
      })
      expect(aiRes.status).toBe(200)
      const sseText = await aiRes.text()
      expect(sseText).toContain('[OkayBase')
      expect(sseText).toContain('AI]')
      expect(sseText).toContain('[DONE]')

      const balAfterAi = (await (
        await fetch(`${server.url}/api/billing/balance`, {
          headers: { authorization: `Bearer ${regJson.accessToken}` },
        })
      ).json()) as { balance: number; reserved: number }
      expect(balAfterAi.balance).toBeLessThan(200)
      expect(balAfterAi.reserved).toBe(0)

      // 5. Stripe webhook idempotency
      const stripeEvent = {
        id: 'evt_test_123',
        type: 'checkout.session.completed',
        data: { object: { metadata: { userId: regJson.user.id, credits: 500 } } },
      }
      const w1 = await fetch(`${server.url}/api/billing/webhook/stripe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(stripeEvent),
      })
      expect(((await w1.json()) as { deduplicated: boolean }).deduplicated).toBe(false)

      const w2 = await fetch(`${server.url}/api/billing/webhook/stripe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(stripeEvent),
      })
      expect(((await w2.json()) as { deduplicated: boolean }).deduplicated).toBe(true)

      const balAfterStripe = (await (
        await fetch(`${server.url}/api/billing/balance`, {
          headers: { authorization: `Bearer ${regJson.accessToken}` },
        })
      ).json()) as { balance: number }
      expect(balAfterStripe.balance).toBe(balAfterAi.balance + 500)

      // 6. Sync mutations push & shapes pull
      const pushRes = await fetch(`${server.url}/api/sync/mutations/demo-app`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${appToken}`,
        },
        body: JSON.stringify({
          mutations: [
            {
              mutationId: 'mut-1',
              tableName: 'projects',
              recordId: 'proj-1',
              op: 'upsert',
              payload: { title: 'Synced from Client A' },
              createdAt: new Date().toISOString(),
            },
          ],
        }),
      })
      expect(pushRes.status).toBe(200)

      const pullRes = await fetch(`${server.url}/api/sync/shapes/demo-app?offset=0`, {
        headers: { authorization: `Bearer ${regJson.accessToken}` },
      })
      expect(pullRes.status).toBe(200)
      const pullJson = (await pullRes.json()) as {
        entries: Array<{ recordId: string; payload: { title: string } }>
      }
      expect(pullJson.entries[0]?.recordId).toBe('proj-1')
      expect(pullJson.entries[0]?.payload.title).toBe('Synced from Client A')

      // 7. Hybrid External App submission, reviews & preview SVG
      const extRes = await fetch(`${server.url}/api/registry/external`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${regJson.accessToken}`,
        },
        body: JSON.stringify({
          appId: 'external-agent-test',
          name: 'External Agent Test',
          version: '1.2.0',
          tagline: 'Legacy desktop agent bridge',
          description: 'Submitted through dual-track hybrid API',
          category: 'agents',
          homepageUrl: 'https://example.com',
          platforms: {
            macos: { kind: 'webpage', url: 'https://example.com/mac' },
            windows: { kind: 'webpage', url: 'https://example.com/win' },
          },
        }),
      })
      expect(extRes.status).toBe(201)

      const revPost = await fetch(`${server.url}/api/registry/apps/external-agent-test/reviews`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${regJson.accessToken}`,
        },
        body: JSON.stringify({
          rating: 5,
          title: 'Works seamlessly',
          body: 'One-click install and discovery works smoothly.',
        }),
      })
      expect(revPost.status).toBe(201)

      const catCheck = (await (await fetch(`${server.url}/api/registry/catalog`)).json()) as {
        apps: Array<{ appId: string; listingType: string; ratingCount: number }>
      }
      const extItem = catCheck.apps.find((a) => a.appId === 'external-agent-test')
      expect(extItem?.listingType).toBe('external')
      expect(extItem?.ratingCount).toBe(1)

      const previewSvgRes = await fetch(`${server.url}/api/assets/preview/external-agent-test.svg`)
      expect(previewSvgRes.status).toBe(200)
      expect(await previewSvgRes.text()).toContain('External Agent Test')
    } finally {
      await server.close()
      await cloud.close()
    }
  })

  it('isolates sync mutations & shapes across users even with identical mutationId/recordId and verifies Stripe webhook HMAC signature when configured', async () => {
    const dir = makeTempDir()
    const webhookSecret = 'whsec_test_secret_123'
    const cloud = await createCloudApp({
      dataDir: dir,
      inMemory: true,
      stripeWebhookSecret: webhookSecret,
      allowManualTopup: false,
    })
    const server = await cloud.listenNode(0)

    try {
      const registerUser = async (email: string, name: string) => {
        const res = await fetch(`${server.url}/api/auth/register`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, password: 'password123', name }),
        })
        expect(res.status).toBe(201)
        return (await res.json()) as { accessToken: string; user: { id: string } }
      }

      const alice = await registerUser('alice@okaybase.ai', 'Alice')
      const bob = await registerUser('bob@okaybase.ai', 'Bob')

      // Push identical mutationId & recordId for Alice and Bob
      const sharedMutationId = 'mut_same_id_1'
      for (const [token, title] of [
        [alice.accessToken, 'Alice Secret Doc'],
        [bob.accessToken, 'Bob Secret Doc'],
      ] as const) {
        const pushRes = await fetch(`${server.url}/api/sync/mutations/demo-app`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            mutations: [
              {
                mutationId: sharedMutationId,
                tableName: 'docs',
                recordId: 'doc-1',
                op: 'upsert',
                payload: { title },
                createdAt: new Date().toISOString(),
              },
            ],
          }),
        })
        expect(pushRes.status).toBe(200)
        expect(((await pushRes.json()) as { applied: number }).applied).toBe(1)
      }

      const alicePull = (await (
        await fetch(`${server.url}/api/sync/shapes/demo-app?offset=0`, {
          headers: { authorization: `Bearer ${alice.accessToken}` },
        })
      ).json()) as { entries: Array<{ payload: { title: string } }> }
      expect(alicePull.entries).toHaveLength(1)
      expect(alicePull.entries[0]?.payload.title).toBe('Alice Secret Doc')

      const bobPull = (await (
        await fetch(`${server.url}/api/sync/shapes/demo-app?offset=0`, {
          headers: { authorization: `Bearer ${bob.accessToken}` },
        })
      ).json()) as { entries: Array<{ payload: { title: string } }> }
      expect(bobPull.entries).toHaveLength(1)
      expect(bobPull.entries[0]?.payload.title).toBe('Bob Secret Doc')

      // Manual topup blocked when allowManualTopup: false
      const topupRes = await fetch(`${server.url}/api/billing/topup`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${alice.accessToken}`,
        },
        body: JSON.stringify({ credits: 100 }),
      })
      expect(topupRes.status).toBe(403)

      // Stripe webhook rejects unsigned or tampered requests when stripeWebhookSecret is set
      const rawEvt = JSON.stringify({
        id: 'evt_hmac_1',
        type: 'checkout.session.completed',
        data: { object: { metadata: { userId: alice.user.id, credits: 300 } } },
      })
      const badHook = await fetch(`${server.url}/api/billing/webhook/stripe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'stripe-signature': 't=1700000000,v1=deadbeef' },
        body: rawEvt,
      })
      expect(badHook.status).toBe(401)

      const ts = '1700000000'
      const sig = createHmac('sha256', webhookSecret).update(`${ts}.${rawEvt}`).digest('hex')
      const goodHook = await fetch(`${server.url}/api/billing/webhook/stripe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'stripe-signature': `t=${ts},v1=${sig}` },
        body: rawEvt,
      })
      expect(goodHook.status).toBe(200)
      expect(((await goodHook.json()) as { ok: boolean }).ok).toBe(true)
    } finally {
      await server.close()
      await cloud.close()
    }
  })
})
