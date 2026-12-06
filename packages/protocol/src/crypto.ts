import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'
import { canonicalJson } from './canonical.js'
import type { SignedEnvelope } from './manifest.js'

export { canonicalJson }

export function sha256Hex(data: Buffer | Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex')
}

export interface Ed25519KeyPair {
  keyId: string
  publicKeyPem: string
  privateKeyPem: string
}

export function generateEd25519KeyPair(keyId = 'okaybase-platform-v1'): Ed25519KeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  return {
    keyId,
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  }
}

export function signEnvelope<T>(
  payload: T,
  privateKeyPem: string,
  keyId = 'okaybase-platform-v1',
): SignedEnvelope<T> {
  const canonical = Buffer.from(canonicalJson(payload), 'utf8')
  const keyObj = createPrivateKey(privateKeyPem)
  const signature = sign(null, canonical, keyObj).toString('base64')
  return {
    algorithm: 'Ed25519',
    keyId,
    payload,
    signature,
  }
}

export function verifyEnvelope<T = unknown>(
  envelope: SignedEnvelope<T>,
  publicKeyPem: string,
): boolean {
  if (!envelope || envelope.algorithm !== 'Ed25519' || typeof envelope.signature !== 'string') {
    return false
  }
  try {
    const canonical = Buffer.from(canonicalJson(envelope.payload), 'utf8')
    const keyObj = createPublicKey(publicKeyPem)
    const sigBuf = Buffer.from(envelope.signature, 'base64')
    return verify(null, canonical, keyObj, sigBuf)
  } catch {
    return false
  }
}
