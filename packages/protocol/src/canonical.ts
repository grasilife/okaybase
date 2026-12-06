/**
 * Produces deterministic JSON stringification with recursively sorted object keys
 * so Ed25519 signatures remain identical across JS engines and key insertion orders.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',') + ']'
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  const parts: string[] = []
  for (const key of keys) {
    const val = record[key]
    if (val === undefined) continue
    parts.push(`${JSON.stringify(key)}:${canonicalJson(val)}`)
  }
  return '{' + parts.join(',') + '}'
}
