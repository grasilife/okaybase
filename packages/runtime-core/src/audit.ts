import fs from 'node:fs'
import path from 'node:path'

export interface AuditEntry {
  ts: string
  traceId: string
  appId: string
  action: string
  permission?: string
  ok: boolean
  durationMs: number
  detail?: Record<string, unknown>
}

export class AuditLogger {
  private readonly logPath: string

  constructor(rootDir: string) {
    const stateDir = path.join(rootDir, 'state')
    fs.mkdirSync(stateDir, { recursive: true })
    this.logPath = path.join(stateDir, 'audit.jsonl')
  }

  record(entry: Omit<AuditEntry, 'ts'>): AuditEntry {
    const full: AuditEntry = {
      ts: new Date().toISOString(),
      ...entry,
    }
    fs.appendFileSync(this.logPath, JSON.stringify(full) + '\n', 'utf8')
    return full
  }

  query(filter?: { appId?: string; action?: string; limit?: number }): AuditEntry[] {
    if (!fs.existsSync(this.logPath)) return []
    const raw = fs.readFileSync(this.logPath, 'utf8')
    const lines = raw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    const entries: AuditEntry[] = []
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line) as AuditEntry
        if (filter?.appId && parsed.appId !== filter.appId) continue
        if (filter?.action && parsed.action !== filter.action) continue
        entries.push(parsed)
      } catch {
        // Ignore malformed trailing lines
      }
    }
    entries.reverse()
    return filter?.limit ? entries.slice(0, filter.limit) : entries
  }
}
