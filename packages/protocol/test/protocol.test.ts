import { describe, expect, it } from 'vitest'
import {
  AppManifestSchema,
  OkayError,
  OkayErrorCode,
  canonicalJson,
} from '../src/index.js'
import {
  generateEd25519KeyPair,
  sha256Hex,
  signEnvelope,
  verifyEnvelope,
} from '../src/crypto.js'

describe('@okaybase/protocol', () => {
  it('validates valid AppManifest and rejects invalid appId', () => {
    const valid = AppManifestSchema.parse({
      appId: 'media-ai-studio',
      name: 'Media AI Studio',
      version: '1.0.0',
      permissions: ['fs:workspace', 'tool:ffmpeg'],
      runtimes: { ffmpeg: '7.1', python: '3.12' },
    })
    expect(valid.schemaVersion).toBe(1)
    expect(valid.entryUi).toBe('ui/index.html')

    expect(() =>
      AppManifestSchema.parse({
        appId: 'Invalid_ID!',
        name: 'Bad',
        version: '1.0.0',
      }),
    ).toThrow()
  })

  it('produces deterministic canonicalJson regardless of key order', () => {
    const a = { b: 2, a: { z: true, x: [3, { k: 1, j: 2 }] } }
    const b = { a: { x: [3, { j: 2, k: 1 }], z: true }, b: 2 }
    expect(canonicalJson(a)).toBe(canonicalJson(b))
    expect(sha256Hex(canonicalJson(a))).toBe(sha256Hex(canonicalJson(b)))
  })

  it('signs and verifies Ed25519 envelopes and rejects tampered payloads', () => {
    const keys = generateEd25519KeyPair('test-key-1')
    const payload = { appId: 'demo-app', version: '1.2.0', trust: 'verified' }
    const env = signEnvelope(payload, keys.privateKeyPem, keys.keyId)

    expect(verifyEnvelope(env, keys.publicKeyPem)).toBe(true)

    // Tamper payload
    const tampered = {
      ...env,
      payload: { ...payload, trust: 'official' },
    }
    expect(verifyEnvelope(tampered, keys.publicKeyPem)).toBe(false)

    // Wrong key
    const otherKeys = generateEd25519KeyPair('other')
    expect(verifyEnvelope(env, otherKeys.publicKeyPem)).toBe(false)
  })

  it('round-trips OkayError via JSON', () => {
    const err = new OkayError(OkayErrorCode.PERMISSION_DENIED, 'fs:workspace denied', {
      retryable: false,
      details: { appId: 'demo-app' },
    })
    const json = err.toJSON()
    const restored = OkayError.fromJSON(json)
    expect(restored.code).toBe(OkayErrorCode.PERMISSION_DENIED)
    expect(restored.message).toBe('fs:workspace denied')
    expect(restored.details).toEqual({ appId: 'demo-app' })
  })
})
