import type { ZodType } from 'zod'
import { getHostBridge } from './local-fn.js'

export interface CreateServerFnDef<TInput, TOutput> {
  name: string
  path?: string
  method?: 'POST' | 'GET'
  input?: ZodType<TInput>
  cloudUrl?: string
  handler?: (args: { input: TInput }) => Promise<TOutput>
}

let defaultCloudUrl = 'http://127.0.0.1:4100'
let defaultTokenProvider: (() => Promise<string | null> | string | null) | undefined

export function configureOkayClient(opts: {
  cloudUrl?: string
  getToken?: () => Promise<string | null> | string | null
}): void {
  if (opts.cloudUrl) defaultCloudUrl = opts.cloudUrl
  if (opts.getToken) defaultTokenProvider = opts.getToken
}

export function createServerFn<TInput = unknown, TOutput = unknown>(
  def: CreateServerFnDef<TInput, TOutput>,
): ((input: TInput) => Promise<TOutput>) & {
  __okayServerMeta: { name: string; path: string; method: 'POST' | 'GET' }
  handler?: (args: { input: TInput }) => Promise<TOutput>
} {
  const endpointPath = def.path ?? `/api/fn/${def.name}`
  const method = def.method ?? 'POST'

  const fn = async (input: TInput): Promise<TOutput> => {
    const parsed = def.input ? def.input.parse(input) : input
    const bridge = getHostBridge()
    let baseUrl = def.cloudUrl ?? defaultCloudUrl
    let token: string | null = defaultTokenProvider ? await defaultTokenProvider() : null

    if (bridge?.getAuthState) {
      const auth = await bridge.getAuthState()
      if (auth.cloudUrl) baseUrl = auth.cloudUrl
      if (auth.token) token = auth.token
    }

    const url = `${baseUrl.replace(/\/$/, '')}${endpointPath}`
    const resp = await fetch(url, {
      method,
      credentials: 'include',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(method === 'POST' ? { body: JSON.stringify(parsed) } : {}),
    })
    if (!resp.ok) {
      throw new Error(`ServerFn ${def.name} failed: HTTP ${resp.status} ${await resp.text()}`)
    }
    return (await resp.json()) as TOutput
  }

  fn.__okayServerMeta = { name: def.name, path: endpointPath, method }
  if (def.handler) fn.handler = def.handler
  return fn
}
