import { Hono } from 'hono'
import { signEnvelope, type Ed25519KeyPair } from '@okaybase/protocol/crypto'

export function createRuntimesRouter(signingKeys: Ed25519KeyPair) {
  const app = new Hono()

  app.get('/api/runtimes/catalog', (c) => {
    const payload = {
      issuedAt: new Date().toISOString(),
      runtimes: [
        {
          tool: 'ffmpeg',
          version: '7.1',
          platforms: ['darwin-arm64', 'win32-x64'],
          bootstrapMode: 'managed-or-system',
        },
        {
          tool: 'uv',
          version: '0.13',
          platforms: ['darwin-arm64', 'win32-x64'],
          bootstrapMode: 'managed-or-system',
        },
      ],
    }
    return c.json(signEnvelope(payload, signingKeys.privateKeyPem, signingKeys.keyId))
  })

  return app
}
