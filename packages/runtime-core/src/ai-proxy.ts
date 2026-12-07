import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  AiBudgetConfigSchema,
  AiChatRequestSchema,
  OkayError,
  OkayErrorCode,
  type AiBudgetConfig,
  type AiChatRequest,
  type AiUsage,
} from '@okaybase/protocol'
import { normalizeProfileId } from './sync-client.js'

export interface SecretStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  delete(key: string): Promise<void>
}

export class MemorySecretStore implements SecretStore {
  private readonly map = new Map<string, string>()

  async get(key: string): Promise<string | null> {
    return this.map.get(key) ?? null
  }
  async set(key: string, value: string): Promise<void> {
    this.map.set(key, value)
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key)
  }
}

export interface AiStreamChunk {
  deltaText: string
  done: boolean
  usage?: AiUsage
  provider: 'platform' | 'byok'
  model: string
}

interface SpendState {
  day: string
  spentToday: number
}

export interface AiProxyOptions {
  rootDir: string
  secrets: SecretStore
  profileId?: string
  cloudUrl?: string
  byokBaseUrl?: string
}

export class AiProxy {
  private readonly rootDir: string
  private readonly secrets: SecretStore
  private profileId: string
  private spendPath: string
  private budgetPath: string
  private cloudUrl: string
  private byokBaseUrl: string

  constructor(opts: AiProxyOptions) {
    this.rootDir = path.resolve(opts.rootDir)
    this.secrets = opts.secrets
    this.profileId = normalizeProfileId(opts.profileId)
    this.cloudUrl = opts.cloudUrl ?? 'http://127.0.0.1:4100'
    this.byokBaseUrl = opts.byokBaseUrl ?? 'https://api.openai.com/v1'
    const stateDir = path.join(this.rootDir, 'profiles', this.profileId, 'state')
    fs.mkdirSync(stateDir, { recursive: true })
    this.spendPath = path.join(stateDir, 'spend.json')
    this.budgetPath = path.join(stateDir, 'budget.json')
  }

  private secretKey(name: string): string {
    return `profile:${this.profileId}:${name}`
  }

  getProfileId(): string {
    return this.profileId
  }

  setProfile(profileId = 'guest'): void {
    const next = normalizeProfileId(profileId)
    if (next === this.profileId) return
    this.profileId = next
    const stateDir = path.join(this.rootDir, 'profiles', this.profileId, 'state')
    fs.mkdirSync(stateDir, { recursive: true })
    this.spendPath = path.join(stateDir, 'spend.json')
    this.budgetPath = path.join(stateDir, 'budget.json')
  }

  setCloudUrl(url: string): void {
    this.cloudUrl = url
  }

  setByokBaseUrl(url: string): void {
    this.byokBaseUrl = url
  }

  getBudget(): AiBudgetConfig {
    if (!fs.existsSync(this.budgetPath)) {
      return AiBudgetConfigSchema.parse({})
    }
    try {
      return AiBudgetConfigSchema.parse(JSON.parse(fs.readFileSync(this.budgetPath, 'utf8')))
    } catch {
      return AiBudgetConfigSchema.parse({})
    }
  }

  setBudget(cfg: Partial<AiBudgetConfig>): AiBudgetConfig {
    const merged = AiBudgetConfigSchema.parse({ ...this.getBudget(), ...cfg })
    const tmp = `${this.budgetPath}.tmp-${randomUUID()}`
    fs.writeFileSync(tmp, JSON.stringify(merged, null, 2))
    fs.renameSync(tmp, this.budgetPath)
    return merged
  }

  getSpendToday(): number {
    const today = new Date().toISOString().slice(0, 10)
    if (!fs.existsSync(this.spendPath)) return 0
    try {
      const state = JSON.parse(fs.readFileSync(this.spendPath, 'utf8')) as SpendState
      return state.day === today ? state.spentToday : 0
    } catch {
      return 0
    }
  }

  private recordSpend(credits: number): void {
    const today = new Date().toISOString().slice(0, 10)
    const next = this.getSpendToday() + credits
    const tmp = `${this.spendPath}.tmp-${randomUUID()}`
    fs.writeFileSync(tmp, JSON.stringify({ day: today, spentToday: next }, null, 2))
    fs.renameSync(tmp, this.spendPath)
  }

  async setByokKey(provider: string, apiKey: string): Promise<void> {
    await this.secrets.set(this.secretKey(`byok:${provider}`), apiKey)
  }

  async hasByokKey(provider = 'openai'): Promise<boolean> {
    const val = await this.secrets.get(this.secretKey(`byok:${provider}`))
    return Boolean(val && val.trim().length > 0)
  }

  async deleteByokKey(provider = 'openai'): Promise<void> {
    await this.secrets.delete(this.secretKey(`byok:${provider}`))
  }

  async setPlatformToken(token: string): Promise<void> {
    await this.secrets.set(this.secretKey('platform:token'), token)
  }

  async getPlatformToken(): Promise<string | null> {
    return this.secrets.get(this.secretKey('platform:token'))
  }

  async clearPlatformToken(): Promise<void> {
    await this.secrets.delete(this.secretKey('platform:token'))
  }

  async chatStream(
    rawReq: AiChatRequest,
    onChunk: (chunk: AiStreamChunk) => void,
    opts?: { signal?: AbortSignal; byokProvider?: string },
  ): Promise<{ text: string; usage: AiUsage; provider: 'platform' | 'byok' }> {
    const req = AiChatRequestSchema.parse(rawReq)
    const byokProvider = opts?.byokProvider ?? 'openai'
    const byokKey = await this.secrets.get(this.secretKey(`byok:${byokProvider}`))
    const useByok = req.provider === 'byok' || (req.provider !== 'platform' && Boolean(byokKey))

    if (useByok) {
      if (!byokKey) {
        throw new OkayError(
          OkayErrorCode.UNAUTHORIZED,
          `BYOK selected for "${byokProvider}" but no key is configured in keychain`,
        )
      }
      return this.streamFromEndpoint(
        `${this.byokBaseUrl.replace(/\/$/, '')}/chat/completions`,
        byokKey,
        req,
        'byok',
        onChunk,
        opts?.signal,
      )
    }

    // Enforce local circuit breaker before spending platform credits
    const budget = this.getBudget()
    const spent = this.getSpendToday()
    if (spent >= budget.maxCreditsPerDay) {
      throw new OkayError(
        OkayErrorCode.BUDGET_EXCEEDED,
        `Daily spending limit reached (${spent}/${budget.maxCreditsPerDay} credits)`,
        { details: { spentToday: spent, maxCreditsPerDay: budget.maxCreditsPerDay } },
      )
    }
    const estimatedTaskCost = Math.max(1, Math.ceil(req.maxTokens / 500))
    if (estimatedTaskCost > budget.maxCreditsPerTask) {
      throw new OkayError(
        OkayErrorCode.BUDGET_EXCEEDED,
        `Task maxTokens implies ~${estimatedTaskCost} credits, exceeding per-task cap ${budget.maxCreditsPerTask}`,
      )
    }

    const token = await this.secrets.get(this.secretKey('platform:token'))
    if (!token) {
      throw new OkayError(
        OkayErrorCode.UNAUTHORIZED,
        'Not signed in to OkayBase Cloud and no BYOK key configured',
      )
    }

    const res = await this.streamFromEndpoint(
      `${this.cloudUrl.replace(/\/$/, '')}/api/ai/v1/chat/completions`,
      token,
      req,
      'platform',
      onChunk,
      opts?.signal,
    )
    this.recordSpend(res.usage.creditsCharged)
    return res
  }

  private async streamFromEndpoint(
    url: string,
    bearerToken: string,
    req: AiChatRequest,
    provider: 'platform' | 'byok',
    onChunk: (chunk: AiStreamChunk) => void,
    signal?: AbortSignal,
  ): Promise<{ text: string; usage: AiUsage; provider: 'platform' | 'byok' }> {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        model: req.model,
        messages: req.messages,
        stream: true,
        max_tokens: req.maxTokens,
        temperature: req.temperature,
      }),
      signal,
    })

    if (!resp.ok) {
      const errBody = await resp.text()
      if (resp.status === 402) {
        throw new OkayError(OkayErrorCode.INSUFFICIENT_CREDITS, errBody || 'Insufficient credits')
      }
      if (resp.status === 401) {
        throw new OkayError(OkayErrorCode.UNAUTHORIZED, errBody || 'Unauthorized AI request')
      }
      throw new OkayError(
        OkayErrorCode.UPSTREAM_ERROR,
        `AI gateway HTTP ${resp.status}: ${errBody}`,
      )
    }

    if (!resp.body) {
      throw new OkayError(OkayErrorCode.UPSTREAM_ERROR, 'AI gateway returned empty body')
    }

    const reader = resp.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let fullText = ''
    let finalUsage: AiUsage = {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      creditsCharged: 0,
    }

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('data:')) continue
        const data = trimmed.slice(5).trim()
        if (data === '[DONE]') {
          onChunk({ deltaText: '', done: true, usage: finalUsage, provider, model: req.model })
          continue
        }
        try {
          const parsed = JSON.parse(data) as {
            choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>
            usage?: {
              prompt_tokens?: number
              completion_tokens?: number
              total_tokens?: number
              credits_charged?: number
            }
          }
          const delta = parsed.choices?.[0]?.delta?.content ?? ''
          if (delta) {
            fullText += delta
            onChunk({ deltaText: delta, done: false, provider, model: req.model })
          }
          if (parsed.usage) {
            finalUsage = {
              promptTokens: parsed.usage.prompt_tokens ?? 0,
              completionTokens: parsed.usage.completion_tokens ?? 0,
              totalTokens: parsed.usage.total_tokens ?? 0,
              creditsCharged:
                provider === 'byok' ? 0 : (parsed.usage.credits_charged ?? 0),
            }
          }
        } catch {
          // Ignore keepalive comments/malformed partial SSE lines
        }
      }
    }

    return { text: fullText, usage: finalUsage, provider }
  }
}
