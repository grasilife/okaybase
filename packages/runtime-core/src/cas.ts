import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { OkayError, OkayErrorCode } from '@okaybase/protocol'
import { sha256Hex } from '@okaybase/protocol/crypto'

export interface CasStats {
  blobCount: number
  totalBytes: number
}

export class CasStore {
  readonly blobsDir: string

  constructor(rootDir: string) {
    this.blobsDir = path.join(rootDir, 'cas', 'blobs')
    fs.mkdirSync(this.blobsDir, { recursive: true })
  }

  private assertValidHash(hash: string): void {
    if (!/^[a-f0-9]{64}$/.test(hash)) {
      throw new OkayError(OkayErrorCode.BLOB_HASH_MISMATCH, `Invalid sha256 hash: ${hash}`)
    }
  }

  getPath(hash: string): string {
    this.assertValidHash(hash)
    return path.join(this.blobsDir, hash.slice(0, 2), hash)
  }

  has(hash: string): boolean {
    if (!/^[a-f0-9]{64}$/.test(hash)) return false
    return fs.existsSync(this.getPath(hash))
  }

  put(bytes: Buffer | Uint8Array, expectedHash?: string): string {
    const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
    const actualHash = sha256Hex(buf)
    if (expectedHash && actualHash !== expectedHash) {
      throw new OkayError(
        OkayErrorCode.BLOB_HASH_MISMATCH,
        `Blob hash mismatch: expected ${expectedHash}, got ${actualHash}`,
        { details: { expectedHash, actualHash } },
      )
    }

    const dest = this.getPath(actualHash)
    if (fs.existsSync(dest)) {
      return actualHash
    }

    fs.mkdirSync(path.dirname(dest), { recursive: true })
    const tmp = `${dest}.tmp-${randomUUID()}`
    fs.writeFileSync(tmp, buf)
    fs.renameSync(tmp, dest)
    return actualHash
  }

  get(hash: string): Buffer {
    const filePath = this.getPath(hash)
    if (!fs.existsSync(filePath)) {
      throw new OkayError(OkayErrorCode.BLOB_NOT_FOUND, `Blob not found: ${hash}`)
    }
    const buf = fs.readFileSync(filePath)
    const actual = sha256Hex(buf)
    if (actual !== hash) {
      throw new OkayError(
        OkayErrorCode.BLOB_HASH_MISMATCH,
        `Corrupted CAS blob ${hash} (got ${actual})`,
      )
    }
    return buf
  }

  materializeToFile(hash: string, destPath: string): void {
    const src = this.getPath(hash)
    if (!fs.existsSync(src)) {
      throw new OkayError(OkayErrorCode.BLOB_NOT_FOUND, `Blob not found in CAS: ${hash}`)
    }
    // Verify integrity before materializing
    const buf = fs.readFileSync(src)
    if (sha256Hex(buf) !== hash) {
      throw new OkayError(OkayErrorCode.BLOB_HASH_MISMATCH, `Corrupted CAS blob: ${hash}`)
    }
    fs.mkdirSync(path.dirname(destPath), { recursive: true })
    const tmp = `${destPath}.tmp-${randomUUID()}`
    try {
      fs.linkSync(src, tmp)
      fs.renameSync(tmp, destPath)
    } catch {
      fs.writeFileSync(tmp, buf)
      fs.renameSync(tmp, destPath)
    }
  }

  stats(): CasStats {
    let blobCount = 0
    let totalBytes = 0
    if (!fs.existsSync(this.blobsDir)) return { blobCount, totalBytes }
    for (const prefix of fs.readdirSync(this.blobsDir)) {
      const prefixDir = path.join(this.blobsDir, prefix)
      if (!fs.statSync(prefixDir).isDirectory()) continue
      for (const file of fs.readdirSync(prefixDir)) {
        if (file.includes('.tmp-')) continue
        const stat = fs.statSync(path.join(prefixDir, file))
        if (stat.isFile()) {
          blobCount++
          totalBytes += stat.size
        }
      }
    }
    return { blobCount, totalBytes }
  }

  gc(keepHashes: Set<string>): { removedBlobs: number; freedBytes: number } {
    let removedBlobs = 0
    let freedBytes = 0
    if (!fs.existsSync(this.blobsDir)) return { removedBlobs, freedBytes }
    for (const prefix of fs.readdirSync(this.blobsDir)) {
      const prefixDir = path.join(this.blobsDir, prefix)
      if (!fs.statSync(prefixDir).isDirectory()) continue
      for (const file of fs.readdirSync(prefixDir)) {
        if (file.includes('.tmp-')) continue
        const full = path.join(prefixDir, file)
        const stat = fs.statSync(full)
        if (stat.isFile() && !keepHashes.has(file)) {
          fs.unlinkSync(full)
          removedBlobs++
          freedBytes += stat.size
        }
      }
      if (fs.readdirSync(prefixDir).length === 0) {
        fs.rmdirSync(prefixDir)
      }
    }
    return { removedBlobs, freedBytes }
  }
}
