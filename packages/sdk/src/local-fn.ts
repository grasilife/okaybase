import {
  OkayError,
  OkayErrorCode,
  type AiChatRequest,
  type AiUsage,
  type LocalFnMeta,
  type Permission,
  type RuntimeRequirements,
  type WebFallback,
} from '@okaybase/protocol'
import type { ZodType, ZodTypeDef } from 'zod'

export interface HostBridge {
  appId: string
  invokeLocalFn: (
    fnName: string,
    input: unknown,
    opts?: {
      onProgress?: (percent: number, message?: string) => void
      signal?: AbortSignal
    },
  ) => Promise<unknown>
  aiChatStream?: (
    req: AiChatRequest,
    onChunk: (chunk: { deltaText: string; done: boolean; usage?: AiUsage; provider: string }) => void,
  ) => Promise<{ text: string; usage: AiUsage; provider: string }>
  sync?: {
    upsert: (table: string, id: string, data: Record<string, unknown>) => Promise<unknown>
    list: (table: string) => Promise<unknown[]>
    remove: (table: string, id: string) => Promise<void>
    pull: () => Promise<{ applied: number; offset: number }>
    push: () => Promise<{ pushed: number; offset: number }>
  }
  getAuthState?: () => Promise<{
    signedIn: boolean
    user?: { id: string; email: string; name?: string }
    cloudUrl: string
    token?: string | null
  }>
  pickWorkspace?: () => Promise<string | null>
  pickMediaFile?: () => Promise<{
    fileName: string
    sizeBytes: number
    mediaUrl: string
  } | null>
  revealInFinder?: (fileName: string) => Promise<void>
}

declare global {
  // Injected by Electron preload in Desktop Host windows
  // eslint-disable-next-line no-var
  var __OKAYBASE_BRIDGE__: HostBridge | undefined
}

export interface LocalFnInvokeOptions {
  onProgress?: (percent: number, message?: string) => void
  signal?: AbortSignal
}

export interface SdkLocalFnContext {
  appId: string
  traceId: string
  signal: AbortSignal
  emitProgress: (percent: number, message?: string) => void
  fs: {
    resolvePath: (targetPath: string) => string
    readText: (targetPath: string) => Promise<string>
    writeText: (targetPath: string, content: string) => Promise<string>
    writeBytes: (targetPath: string, data: Uint8Array) => Promise<string>
    exists: (targetPath: string) => Promise<boolean>
    listDir: (targetPath?: string) => Promise<string[]>
    toMediaUrl: (absOrRelPath: string) => string
  }
  tools: {
    ffmpeg: {
      run: (
        args: string[],
        opts?: {
          cwd?: string
          durationSec?: number
          onProgress?: (percent: number, rawLine: string) => void
        },
      ) => Promise<{ exitCode: number; stdout: string; stderr: string }>
    }
    python: {
      ensureVenv: (opts?: { pythonVersion?: string; packages?: string[] }) => Promise<{
        venvDir: string
        pythonPath: string
      }>
      run: (
        script: { code?: string; filePath?: string },
        args?: string[],
        opts?: { cwd?: string; env?: Record<string, string>; timeoutMs?: number },
      ) => Promise<{ exitCode: number; stdout: string; stderr: string }>
    }
  }
  ai: {
    chatStream: (
      req: AiChatRequest,
      onChunk?: (chunk: {
        deltaText: string
        done: boolean
        usage?: AiUsage
        provider: 'platform' | 'byok'
        model: string
      }) => void,
    ) => Promise<{ text: string; usage: AiUsage; provider: 'platform' | 'byok' }>
  }
  db: {
    upsert: (table: string, id: string, data: Record<string, unknown>) => Promise<unknown>
    get: (table: string, id: string) => Promise<unknown>
    list: (table: string) => Promise<unknown[]>
    remove: (table: string, id: string) => Promise<void>
  }
}

export interface CreateLocalFnDef<TInput, TOutput> {
  name: string
  input?: ZodType<TInput, ZodTypeDef, unknown>
  permissions?: Permission[]
  runtimes?: RuntimeRequirements
  webFallback?: WebFallback
  browserFallback?: (input: TInput, opts?: LocalFnInvokeOptions) => Promise<TOutput>
  cloudFallback?: (input: TInput, opts?: LocalFnInvokeOptions) => Promise<TOutput>
  handler?: (args: { input: TInput; ctx: SdkLocalFnContext }) => Promise<TOutput>
}

export type LocalFnCallable<TInput, TOutput> = ((
  input: TInput,
  opts?: LocalFnInvokeOptions,
) => Promise<TOutput>) & {
  __okayLocalMeta: LocalFnMeta
  handler?: (args: { input: TInput; ctx: SdkLocalFnContext }) => Promise<TOutput>
}

type DesktopRequiredListener = (info: { fnName: string; permissions: Permission[] }) => void
const desktopRequiredListeners = new Set<DesktopRequiredListener>()

export function onDesktopRequired(listener: DesktopRequiredListener): () => void {
  desktopRequiredListeners.add(listener)
  return () => desktopRequiredListeners.delete(listener)
}

export function isDesktopHost(): boolean {
  return typeof globalThis.__OKAYBASE_BRIDGE__ !== 'undefined'
}

export function getHostBridge(): HostBridge | undefined {
  return globalThis.__OKAYBASE_BRIDGE__
}

export function createLocalFn<TInput = unknown, TOutput = unknown>(
  def: CreateLocalFnDef<TInput, TOutput>,
): LocalFnCallable<TInput, TOutput> {
  const meta: LocalFnMeta = {
    name: def.name,
    permissions: def.permissions ?? [],
    runtimes: def.runtimes,
    webFallback: def.webFallback ?? 'desktop-required',
  }

  const callable = async (input: TInput, opts?: LocalFnInvokeOptions): Promise<TOutput> => {
    const parsedInput = def.input ? def.input.parse(input) : input
    const bridge = getHostBridge()
    if (bridge) {
      return (await bridge.invokeLocalFn(def.name, parsedInput, opts)) as TOutput
    }

    if (meta.webFallback === 'browser' && def.browserFallback) {
      return def.browserFallback(parsedInput, opts)
    }
    if (meta.webFallback === 'cloud' && def.cloudFallback) {
      return def.cloudFallback(parsedInput, opts)
    }

    for (const listener of desktopRequiredListeners) {
      listener({ fnName: def.name, permissions: meta.permissions })
    }

    throw new OkayError(
      OkayErrorCode.WEB_FALLBACK_DESKTOP_REQUIRED,
      `Local function "${def.name}" requires OkayBase Desktop Host`,
      { details: { fnName: def.name, permissions: meta.permissions } },
    )
  }

  callable.__okayLocalMeta = meta
  if (def.handler) {
    callable.handler = def.handler
  }
  return callable
}
