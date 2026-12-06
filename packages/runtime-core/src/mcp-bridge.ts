import http from 'node:http'
import { randomBytes } from 'node:crypto'

export interface McpToolDef {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  handler: (args: Record<string, unknown>) => Promise<unknown>
}

export class LocalMcpServer {
  private server: http.Server | null = null
  private readonly tools = new Map<string, McpToolDef>()
  readonly token: string
  private boundPort = 0

  constructor(token?: string) {
    this.token = token ?? randomBytes(24).toString('hex')
  }

  registerTool(tool: McpToolDef): void {
    this.tools.set(tool.name, tool)
  }

  unregisterTool(name: string): void {
    this.tools.delete(name)
  }

  getUrl(): string {
    return `http://127.0.0.1:${this.boundPort}/mcp`
  }

  async start(port = 0): Promise<number> {
    if (this.server) return this.boundPort

    this.server = http.createServer(async (req, res) => {
      // Origin guard: reject non-local Origins
      const origin = req.headers.origin
      if (origin) {
        const allowed =
          origin.startsWith('http://127.0.0.1') ||
          origin.startsWith('http://localhost') ||
          origin.startsWith('okayapp://')
        if (!allowed) {
          res.writeHead(403, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ code: -32003, message: 'forbidden origin' }))
          return
        }
      }

      if (req.url === '/health' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, tools: this.tools.size }))
        return
      }

      if (req.url !== '/mcp' || req.method !== 'POST') {
        res.writeHead(405, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ code: -32601, message: 'method not allowed' }))
        return
      }

      const auth = req.headers.authorization
      if (auth !== `Bearer ${this.token}`) {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ code: -32001, message: 'unauthorized' }))
        return
      }

      const chunks: Buffer[] = []
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }

      let body: { id?: unknown; method?: string; params?: Record<string, unknown> }
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as typeof body
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }))
        return
      }

      const id = body.id ?? null
      try {
        if (body.method === 'initialize') {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(
            JSON.stringify({
              jsonrpc: '2.0',
              id,
              result: {
                protocolVersion: '2025-11-25',
                capabilities: { tools: {} },
                serverInfo: { name: 'okaybase-local-mcp', version: '0.1.0' },
              },
            }),
          )
          return
        }

        if (body.method === 'tools/list') {
          const list = Array.from(this.tools.values()).map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          }))
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ jsonrpc: '2.0', id, result: { tools: list } }))
          return
        }

        if (body.method === 'tools/call') {
          const name = String(body.params?.name ?? '')
          const args = (body.params?.arguments ?? {}) as Record<string, unknown>
          const tool = this.tools.get(name)
          if (!tool) {
            res.writeHead(200, { 'content-type': 'application/json' })
            res.end(
              JSON.stringify({
                jsonrpc: '2.0',
                id,
                error: { code: -32602, message: `Unknown tool: ${name}` },
              }),
            )
            return
          }
          const result = await tool.handler(args)
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(
            JSON.stringify({
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(result) }],
              },
            }),
          )
          return
        }

        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Method not found: ${body.method}` },
          }),
        )
      } catch (err) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id,
            error: {
              code: -32000,
              message: err instanceof Error ? err.message : String(err),
            },
          }),
        )
      }
    })

    await new Promise<void>((resolve) => {
      this.server!.listen(port, '127.0.0.1', () => {
        const addr = this.server!.address()
        if (addr && typeof addr === 'object') {
          this.boundPort = addr.port
        }
        resolve()
      })
    })
    return this.boundPort
  }

  async stop(): Promise<void> {
    if (!this.server) return
    await new Promise<void>((resolve) => {
      this.server!.close(() => resolve())
    })
    this.server = null
  }
}
