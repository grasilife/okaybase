import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { AwsClient } from 'aws4fetch'
import { OkayError, OkayErrorCode } from '@okaybase/protocol'
import { sha256Hex } from '@okaybase/protocol/crypto'

export interface BlobStore {
  has(sha256: string): Promise<boolean>
  put(sha256: string, bytes: Buffer): Promise<void>
  get(sha256: string): Promise<Buffer | null>
}

export class LocalBlobStore implements BlobStore {
  readonly dir: string

  constructor(dir: string) {
    this.dir = path.resolve(dir)
    fs.mkdirSync(this.dir, { recursive: true })
  }

  private blobPath(sha256: string): string {
    if (!/^[a-f0-9]{64}$/.test(sha256)) {
      throw new OkayError(OkayErrorCode.BLOB_HASH_MISMATCH, `Invalid sha256: ${sha256}`)
    }
    return path.join(this.dir, sha256.slice(0, 2), sha256)
  }

  async has(sha256: string): Promise<boolean> {
    if (!/^[a-f0-9]{64}$/.test(sha256)) return false
    return fs.existsSync(this.blobPath(sha256))
  }

  async put(sha256: string, bytes: Buffer): Promise<void> {
    const actual = sha256Hex(bytes)
    if (actual !== sha256) {
      throw new OkayError(
        OkayErrorCode.BLOB_HASH_MISMATCH,
        `Uploaded blob sha256 mismatch: expected ${sha256}, got ${actual}`,
      )
    }
    const target = this.blobPath(sha256)
    if (fs.existsSync(target)) return
    fs.mkdirSync(path.dirname(target), { recursive: true })
    const tmp = `${target}.tmp-${randomUUID()}`
    fs.writeFileSync(tmp, bytes)
    fs.renameSync(tmp, target)
  }

  async get(sha256: string): Promise<Buffer | null> {
    const target = this.blobPath(sha256)
    if (!fs.existsSync(target)) return null
    return fs.readFileSync(target)
  }
}

export class R2BlobStore implements BlobStore {
  private readonly aws: AwsClient
  private readonly baseUrl: string

  constructor(opts: {
    endpoint: string
    bucket: string
    accessKeyId: string
    secretAccessKey: string
  }) {
    this.aws = new AwsClient({
      accessKeyId: opts.accessKeyId,
      secretAccessKey: opts.secretAccessKey,
      service: 's3',
      region: 'auto',
    })
    this.baseUrl = `${opts.endpoint.replace(/\/$/, '')}/${opts.bucket}/blobs`
  }

  async has(sha256: string): Promise<boolean> {
    const resp = await this.aws.fetch(`${this.baseUrl}/${sha256}`, { method: 'HEAD' })
    return resp.ok
  }

  async put(sha256: string, bytes: Buffer): Promise<void> {
    const actual = sha256Hex(bytes)
    if (actual !== sha256) {
      throw new OkayError(OkayErrorCode.BLOB_HASH_MISMATCH, 'Uploaded blob hash mismatch')
    }
    const resp = await this.aws.fetch(`${this.baseUrl}/${sha256}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array(bytes),
    })
    if (!resp.ok) {
      throw new OkayError(OkayErrorCode.UPSTREAM_ERROR, `R2 PUT failed: HTTP ${resp.status}`)
    }
  }

  async get(sha256: string): Promise<Buffer | null> {
    const resp = await this.aws.fetch(`${this.baseUrl}/${sha256}`, { method: 'GET' })
    if (resp.status === 404) return null
    if (!resp.ok) {
      throw new OkayError(OkayErrorCode.UPSTREAM_ERROR, `R2 GET failed: HTTP ${resp.status}`)
    }
    return Buffer.from(await resp.arrayBuffer())
  }
}
