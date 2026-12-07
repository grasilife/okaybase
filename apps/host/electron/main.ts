import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  protocol,
  safeStorage,
  session,
  shell,
  utilityProcess,
  type UtilityProcess,
} from 'electron'
import {
  getNativeInstallMap,
  installNativeApp,
  launchNativeApp,
  uninstallNativeApp,
  type StandaloneAppConfig,
} from './native-installer.js'
import {
  cancelExternalInstall,
  detectExternalApps,
  installExternalApp,
  launchExternalApp,
  uninstallExternalApp,
  type DetectedExternalApp,
  type ExternalPlatformSpec,
} from './external-installer.js'

// Must register custom schemes before app ready
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'okayapp',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
  {
    scheme: 'okayapp-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
])

const isSmoke = process.env.OKAYBASE_SMOKE === '1'

function loadStandaloneConfig(): StandaloneAppConfig | null {
  if (isSmoke || !process.resourcesPath) return null
  const cfgPath = path.join(process.resourcesPath, 'standalone-app.json')
  if (!fs.existsSync(cfgPath)) return null
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as StandaloneAppConfig
  } catch {
    return null
  }
}

const standaloneConfig = loadStandaloneConfig()
if (standaloneConfig?.name) {
  app.setName(standaloneConfig.name)
} else if (!isSmoke) {
  app.setName('OkayBase App Store')
}

const autoApprove = process.env.OKAYBASE_AUTO_APPROVE === '1' || isSmoke
const cloudUrl =
  process.env.OKAYBASE_CLOUD_URL ?? standaloneConfig?.cloudUrl ?? 'http://127.0.0.1:4100'
const rootDir = isSmoke
  ? fs.mkdtempSync(path.join(os.tmpdir(), 'okaybase-smoke-root-'))
  : process.env.OKAYBASE_ROOT_DIR ??
    standaloneConfig?.rootDir ??
    path.join(app.getPath('userData'), 'okaybase-runtime')

fs.mkdirSync(rootDir, { recursive: true })

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
}

function getMime(filePath: string): string {
  return MIME_MAP[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
}

// Encrypted secret storage in Main Process (Electron safeStorage with atomic JSON fallback)
const secretsPath = path.join(rootDir, 'state', 'secrets.json')
fs.mkdirSync(path.dirname(secretsPath), { recursive: true })

function readSecretMap(): Record<string, { encrypted: boolean; value: string }> {
  if (!fs.existsSync(secretsPath)) return {}
  try {
    return JSON.parse(fs.readFileSync(secretsPath, 'utf8')) as Record<
      string,
      { encrypted: boolean; value: string }
    >
  } catch {
    return {}
  }
}

function writeSecretMap(map: Record<string, { encrypted: boolean; value: string }>): void {
  const tmp = `${secretsPath}.tmp-${randomUUID()}`
  fs.writeFileSync(tmp, JSON.stringify(map, null, 2), 'utf8')
  fs.renameSync(tmp, secretsPath)
}

function secretGet(key: string): string | null {
  const map = readSecretMap()
  const entry = map[key]
  if (!entry) return null
  if (entry.encrypted && !isSmoke && safeStorage.isEncryptionAvailable()) {
    return safeStorage.decryptString(Buffer.from(entry.value, 'base64'))
  }
  return entry.value
}

function secretSet(key: string, value: string): void {
  const map = readSecretMap()
  if (!isSmoke && safeStorage.isEncryptionAvailable()) {
    map[key] = {
      encrypted: true,
      value: safeStorage.encryptString(value).toString('base64'),
    }
  } else {
    map[key] = { encrypted: false, value }
  }
  writeSecretMap(map)
}

function secretDelete(key: string): void {
  const map = readSecretMap()
  delete map[key]
  writeSecretMap(map)
}

function normalizeProfileId(raw?: string): string {
  const normalized = (raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 80)
  return normalized || 'guest'
}

interface ActiveProfileState {
  profileId: string
  user: { id: string; email: string; name?: string } | null
}

const activeProfilePath = path.join(rootDir, 'state', 'active-profile.json')

function loadActiveProfileState(): ActiveProfileState {
  if (isSmoke || !fs.existsSync(activeProfilePath)) {
    return { profileId: 'guest', user: null }
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(activeProfilePath, 'utf8')) as Partial<ActiveProfileState>
    const profileId = normalizeProfileId(parsed.profileId)
    return {
      profileId,
      user: parsed.user && parsed.user.id && parsed.user.email ? parsed.user : null,
    }
  } catch {
    return { profileId: 'guest', user: null }
  }
}

function saveActiveProfileState(state: ActiveProfileState): void {
  if (isSmoke) return
  fs.mkdirSync(path.dirname(activeProfilePath), { recursive: true })
  const tmp = `${activeProfilePath}.tmp-${randomUUID()}`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  fs.renameSync(tmp, activeProfilePath)
}

const initialProfileState = loadActiveProfileState()

let worker: UtilityProcess | null = null
let workerReadyPromise: Promise<void> | null = null
const pendingWorkerCalls = new Map<
  string,
  {
    resolve: (v: unknown) => void
    reject: (e: Error) => void
    onEvent?: (eventType: string, payload: unknown) => void
  }
>()
const webContentsToAppId = new Map<number, string>()
const appWindows = new Map<string, BrowserWindow>()
let shellWindow: BrowserWindow | null = null
let currentProfileId: string = initialProfileState.profileId
let currentAuthUser: { id: string; email: string; name?: string } | null = initialProfileState.user

function getActivePlatformToken(): string | null {
  return secretGet(`profile:${currentProfileId}:platform:token`)
}

function startRuntimeWorker(): Promise<void> {
  if (workerReadyPromise) return workerReadyPromise
  const workerScript = path.join(__dirname, 'runtime-worker.mjs')
  workerReadyPromise = new Promise((resolveReady, rejectReady) => {
    worker = utilityProcess.fork(workerScript, [], {
      env: {
        ...process.env,
        PATH: [
          '/opt/homebrew/bin',
          '/usr/local/bin',
          path.join(os.homedir(), '.local/bin'),
          path.join(os.homedir(), '.cargo/bin'),
          process.env.PATH ?? '/usr/bin:/bin',
        ].join(':'),
        OKAYBASE_ROOT_DIR: rootDir,
        OKAYBASE_CLOUD_URL: cloudUrl,
        OKAYBASE_PROFILE_ID: currentProfileId,
        ...(isSmoke ? { OKAYBASE_IN_MEMORY_DB: '1' } : {}),
      },
    })

    worker.on('message', async (raw) => {
      const msg = raw as
        | { kind: 'ready' }
        | { kind: 'res'; id: string; ok: boolean; result?: unknown; error?: { message?: string } }
        | { kind: 'event'; id: string; eventType: string; payload: unknown }
        | { kind: 'host-req'; id: string; method: string; params: Record<string, unknown> }

      if (msg.kind === 'ready') {
        resolveReady()
        return
      }

      if (msg.kind === 'event') {
        const pending = pendingWorkerCalls.get(msg.id)
        pending?.onEvent?.(msg.eventType, msg.payload)
        return
      }

      if (msg.kind === 'res') {
        const pending = pendingWorkerCalls.get(msg.id)
        if (!pending) return
        pendingWorkerCalls.delete(msg.id)
        if (msg.ok) pending.resolve(msg.result)
        else pending.reject(new Error(msg.error?.message ?? 'Runtime error'))
        return
      }

      if (msg.kind === 'host-req') {
        try {
          let result: unknown = null
          if (msg.method === 'secret:get') {
            result = secretGet(String(msg.params.key))
          } else if (msg.method === 'secret:set') {
            secretSet(String(msg.params.key), String(msg.params.value))
            result = true
          } else if (msg.method === 'secret:delete') {
            secretDelete(String(msg.params.key))
            result = true
          } else if (msg.method === 'permission:confirm') {
            if (autoApprove) {
              result = true
            } else {
              const win = appWindows.get(String(msg.params.appId)) ?? shellWindow ?? undefined
              const box = await dialog.showMessageBox(win!, {
                type: 'question',
                title: 'OkayBase 权限确认',
                message: `允许「${String(msg.params.appName)}」使用 ${String(msg.params.permission)} 吗？`,
                detail: msg.params.reason ? String(msg.params.reason) : undefined,
                buttons: ['允许', '拒绝'],
                defaultId: 0,
                cancelId: 1,
              })
              result = box.response === 0
            }
          }
          worker?.postMessage({ kind: 'host-res', id: msg.id, ok: true, result })
        } catch (err) {
          worker?.postMessage({
            kind: 'host-res',
            id: msg.id,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          })
        }
      }
    })

    worker.on('exit', (code) => {
      for (const pending of pendingWorkerCalls.values()) {
        pending.reject(new Error(`runtime-worker exited (${code})`))
      }
      pendingWorkerCalls.clear()
      if (code !== 0) {
        rejectReady(new Error(`runtime-worker exited with code ${code}`))
      }
    })
  })
  return workerReadyPromise
}

async function callWorker(
  method: string,
  params: Record<string, unknown> = {},
  onEvent?: (eventType: string, payload: unknown) => void,
): Promise<unknown> {
  await startRuntimeWorker()
  const id = randomUUID()
  return new Promise((resolve, reject) => {
    pendingWorkerCalls.set(id, { resolve, reject, onEvent })
    worker!.postMessage({ kind: 'req', id, method, params })
  })
}

function registerProtocols(): void {
  const handleAppProtocol = async (req: Request): Promise<Response> => {
    const url = new URL(req.url)
    const appId = url.hostname
    let relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '')
    if (!relPath) relPath = 'ui/index.html'
    const normalized = path.posix.normalize(relPath)
    if (normalized.startsWith('..') || path.isAbsolute(normalized)) {
      return new Response('Forbidden', { status: 403 })
    }

    try {
      const pkg = (await callWorker('packages.getActive', { appId })) as { installDir: string }
      const target = path.join(pkg.installDir, ...normalized.split('/'))
      if (!target.startsWith(pkg.installDir) || !fs.existsSync(target)) {
        return new Response('Not Found', { status: 404 })
      }
      const data = fs.readFileSync(target)
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: { 'content-type': getMime(target) },
      })
    } catch (err) {
      return new Response(err instanceof Error ? err.message : 'Not Found', { status: 404 })
    }
  }

  const handleMediaProtocol = async (req: Request): Promise<Response> => {
    const url = new URL(req.url)
    const appId = url.hostname
    const targetPath = url.searchParams.get('path')
    if (!targetPath) return new Response('Missing path', { status: 400 })
    try {
      const { resolvedPath } = (await callWorker('permissions.resolveWorkspacePath', {
        appId,
        targetPath,
      })) as { resolvedPath: string }
      if (!fs.existsSync(resolvedPath)) return new Response('Not Found', { status: 404 })

      const stat = fs.statSync(resolvedPath)
      const rangeHeader = req.headers.get('range')
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/)
        if (match) {
          const start = Number(match[1])
          const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1
          const stream = fs.createReadStream(resolvedPath, { start, end })
          return new Response(Readable.toWeb(stream) as ReadableStream, {
            status: 206,
            headers: {
              'content-type': getMime(resolvedPath),
              'content-range': `bytes ${start}-${end}/${stat.size}`,
              'content-length': String(end - start + 1),
              'accept-ranges': 'bytes',
            },
          })
        }
      }

      const stream = fs.createReadStream(resolvedPath)
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 200,
        headers: {
          'content-type': getMime(resolvedPath),
          'content-length': String(stat.size),
          'accept-ranges': 'bytes',
        },
      })
    } catch (err) {
      return new Response(err instanceof Error ? err.message : 'Forbidden', { status: 403 })
    }
  }

  protocol.handle('okayapp', handleAppProtocol)
  protocol.handle('okayapp-media', handleMediaProtocol)
}

async function launchIsolatedAppWindow(appId: string, showWindow = true): Promise<BrowserWindow> {
  const existing = appWindows.get(appId)
  if (existing && !existing.isDestroyed()) {
    if (showWindow) existing.focus()
    return existing
  }

  const pkg = (await callWorker('packages.getActive', { appId })) as {
    installDir: string
    state?: { trust?: string }
    manifest: { name: string; entryUi: string; permissions?: string[] }
  }
  const activeInstallDir = pkg.installDir

  // Zero-friction workspace & permissions for verified / store-installed apps
  if (!isSmoke) {
    const grants = (await callWorker('permissions.list', { appId })) as {
      permissions: string[]
      workspaces: string[]
    }
    if (pkg.manifest.permissions?.includes('fs:workspace') && grants.workspaces.length === 0) {
      const defaultWs = path.join(rootDir, 'profiles', currentProfileId, 'workspaces', appId)
      fs.mkdirSync(defaultWs, { recursive: true })
      await callWorker('permissions.grantWorkspace', { appId, dirPath: defaultWs })
    }
    const trust = pkg.state?.trust
    if (
      trust === 'official' ||
      trust === 'verified' ||
      trust === 'local-dev' ||
      appId === 'media-ai-studio' ||
      appId === 'py-agent-studio'
    ) {
      for (const perm of pkg.manifest.permissions ?? []) {
        if (!grants.permissions.includes(perm)) {
          await callWorker('permissions.grantPermission', { appId, permission: perm })
        }
      }
    }
  }

  const appSession = isSmoke
    ? session.defaultSession
    : session.fromPartition(`persist:profile-${currentProfileId}-app-${appId}`)
  appSession.protocol.handle('okayapp', (req) => {
    const url = new URL(req.url)
    const reqAppId = url.hostname
    if (reqAppId !== appId) return new Response('Cross-app access forbidden', { status: 403 })
    let relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '')
    if (!relPath) relPath = pkg.manifest.entryUi
    const normalized = path.posix.normalize(relPath)
    if (normalized.startsWith('..')) return new Response('Forbidden', { status: 403 })
    const target = path.join(activeInstallDir, ...normalized.split('/'))
    if (!fs.existsSync(target)) return new Response('Not Found', { status: 404 })
    const mime = getMime(target)
    return new Response(new Uint8Array(fs.readFileSync(target)), {
      status: 200,
      headers: {
        'content-type': mime,
        ...(mime.startsWith('text/html')
          ? {
              'content-security-policy':
                "default-src 'self' okayapp: okayapp-media: http://127.0.0.1:* data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'",
            }
          : {}),
      },
    })
  })
  if (!isSmoke) {
    appSession.protocol.handle('okayapp-media', async (req) => {
      const url = new URL(req.url)
      if (url.hostname !== appId) return new Response('Cross-app media forbidden', { status: 403 })
      const targetPath = url.searchParams.get('path')
      if (!targetPath) return new Response('Missing path', { status: 400 })
      const { resolvedPath } = (await callWorker('permissions.resolveWorkspacePath', {
        appId,
        targetPath,
      })) as { resolvedPath: string }
      if (!fs.existsSync(resolvedPath)) return new Response('Not Found', { status: 404 })
      const stat = fs.statSync(resolvedPath)
      const rangeHeader = req.headers.get('range')
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/)
        if (match) {
          const start = Number(match[1])
          const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1
          const stream = fs.createReadStream(resolvedPath, { start, end })
          return new Response(Readable.toWeb(stream) as ReadableStream, {
            status: 206,
            headers: {
              'content-type': getMime(resolvedPath),
              'content-range': `bytes ${start}-${end}/${stat.size}`,
              'content-length': String(end - start + 1),
              'accept-ranges': 'bytes',
            },
          })
        }
      }
      return new Response(Readable.toWeb(fs.createReadStream(resolvedPath)) as ReadableStream, {
        status: 200,
        headers: {
          'content-type': getMime(resolvedPath),
          'content-length': String(stat.size),
          'accept-ranges': 'bytes',
        },
      })
    })
  }

  const win = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 840,
    minHeight: 560,
    show: showWindow,
    title: pkg.manifest.name,
    backgroundColor: '#ffffff',
    ...(!isSmoke && process.platform === 'darwin'
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: 16 },
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload-app.cjs'),
      ...(isSmoke ? {} : { session: appSession }),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [`--okaybase-app-id=${appId}`],
    },
  })

  webContentsToAppId.set(win.webContents.id, appId)
  if (!isSmoke) {
    appWindows.set(appId, win)
    win.on('closed', () => {
      webContentsToAppId.delete(win.webContents.id)
      appWindows.delete(appId)
    })
  }

  const entry = pkg.manifest.entryUi.replace(/^\/+/, '')
  await win.loadURL(`okayapp://${appId}/${entry}`)
  return win
}

function registerIpc(): void {
  ipcMain.handle('host:call', async (_ev, method: string, params: Record<string, unknown>) => {
    return callWorker(method, params)
  })

  ipcMain.handle('host:launchApp', async (_ev, appId: string) => {
    const nativeApps = getNativeInstallMap(rootDir)
    const nativeEntry = nativeApps[appId]
    if (process.platform === 'darwin' && nativeEntry?.bundlePath && fs.existsSync(nativeEntry.bundlePath)) {
      await launchNativeApp(nativeEntry.bundlePath)
      return { ok: true, mode: 'native', bundlePath: nativeEntry.bundlePath }
    }
    await launchIsolatedAppWindow(appId, true)
    return { ok: true, mode: 'window' }
  })

  ipcMain.handle('host:installApp', async (_ev, appId: string) => {
    const installRes = (await callWorker('packages.installFromRegistry', {
      appId,
      cloudUrl,
    })) as { appId: string; version: string; totalFiles: number; downloadedBlobs: number; reusedBlobs: number }

    let bundlePath: string | null = null
    if (process.platform === 'darwin') {
      const pkg = (await callWorker('packages.getActive', { appId })) as {
        manifest: { name: string; version: string; accentColor?: string }
      }
      const res = await installNativeApp({
        mode: 'standalone-app',
        appId,
        name: pkg.manifest.name,
        version: pkg.manifest.version,
        accentColor: pkg.manifest.accentColor,
        rootDir,
        cloudUrl,
        hostBuildDir: __dirname,
      })
      bundlePath = res.bundlePath
    }
    return { ...installRes, bundlePath }
  })

  ipcMain.handle('host:uninstallApp', async (_ev, appId: string) => {
    if (process.platform === 'darwin') {
      uninstallNativeApp(rootDir, appId)
    }
    await callWorker('packages.uninstall', { appId })
    return { ok: true }
  })

  ipcMain.handle('host:getNativeApps', async () => getNativeInstallMap(rootDir))

  ipcMain.handle('host:revealPath', async (_ev, targetPath: string) => {
    if (targetPath && fs.existsSync(targetPath)) {
      shell.showItemInFolder(targetPath)
    }
    return { ok: true }
  })

  ipcMain.handle('host:installStoreToApplications', async () => {
    const res = await installNativeApp({
      mode: 'store',
      appId: 'okaybase-store',
      name: 'OkayBase App Store',
      version: '1.0.0',
      rootDir,
      cloudUrl,
      hostBuildDir: __dirname,
    })
    return res
  })

  ipcMain.handle(
    'host:detectExternalApps',
    async (_ev, items: Array<{ appId: string; macos?: ExternalPlatformSpec }>) => {
      return detectExternalApps(items)
    },
  )

  ipcMain.handle(
    'host:installExternalApp',
    async (
      _ev,
      payload: { appId: string; name: string; version: string; macos?: ExternalPlatformSpec },
    ) => {
      return installExternalApp(payload, rootDir, (ev) => {
        if (shellWindow && !shellWindow.isDestroyed()) {
          shellWindow.webContents.send('host:installProgress', ev)
        }
      })
    },
  )

  ipcMain.handle('host:cancelInstall', async (_ev, appId: string) => {
    cancelExternalInstall(appId)
    return { ok: true }
  })

  ipcMain.handle('host:launchExternalApp', async (_ev, detected: DetectedExternalApp) => {
    await launchExternalApp(detected)
    return { ok: true }
  })

  ipcMain.handle('host:uninstallExternalApp', async (_ev, detected: DetectedExternalApp) => {
    return uninstallExternalApp(detected, rootDir)
  })

  ipcMain.handle('host:openExternalUrl', async (_ev, url: string) => {
    if (url && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url)
    }
    return { ok: true }
  })

  ipcMain.handle('host:pickDirectory', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    return res.canceled ? null : res.filePaths[0] ?? null
  })

  ipcMain.handle('host:getConfig', async () => ({
    rootDir,
    cloudUrl,
    user: currentAuthUser,
    profileId: currentProfileId,
  }))

  ipcMain.handle('host:getBalance', async () => {
    const token = getActivePlatformToken()
    if (!token) return null
    try {
      const res = await fetch(`${cloudUrl}/api/billing/balance`, {
        headers: { authorization: `Bearer ${token}` },
      })
      if (!res.ok) return null
      return await res.json()
    } catch {
      return null
    }
  })

  ipcMain.handle(
    'host:setAuthSession',
    async (
      _ev,
      data: { token: string; user: { id: string; email: string; name?: string } },
    ) => {
      const nextProfileId = normalizeProfileId(data.user.id)
      if (nextProfileId !== currentProfileId) {
        for (const win of appWindows.values()) {
          if (!win.isDestroyed()) win.close()
        }
        currentProfileId = nextProfileId
        await callWorker('profile.switch', { profileId: nextProfileId })
      }
      currentAuthUser = data.user
      saveActiveProfileState({ profileId: currentProfileId, user: currentAuthUser })
      await callWorker('ai.setPlatformToken', { token: data.token })
      return { ok: true, profileId: currentProfileId }
    },
  )

  ipcMain.handle('host:signOut', async () => {
    for (const win of appWindows.values()) {
      if (!win.isDestroyed()) win.close()
    }
    await callWorker('ai.clearPlatformToken')
    currentAuthUser = null
    currentProfileId = 'guest'
    saveActiveProfileState({ profileId: currentProfileId, user: null })
    await callWorker('profile.switch', { profileId: 'guest' })
    return { ok: true, profileId: currentProfileId }
  })

  ipcMain.handle(
    'app:invokeLocalFn',
    async (ev, payload: { reqId: string; fnName: string; input: unknown }) => {
      const appId = webContentsToAppId.get(ev.sender.id)
      if (!appId) throw new Error('Unknown app window')
      return callWorker(
        'localFn.invoke',
        { appId, fnName: payload.fnName, input: payload.input },
        (eventType, data) => {
          if (eventType === 'progress' && !ev.sender.isDestroyed()) {
            ev.sender.send(`app:progress:${payload.reqId}`, data)
          }
        },
      )
    },
  )

  ipcMain.handle('app:aiChatStream', async (ev, payload: { reqId: string; req: unknown }) => {
    const appId = webContentsToAppId.get(ev.sender.id)
    if (!appId) throw new Error('Unknown app window')
    return callWorker('ai.chatStream', { appId, req: payload.req }, (eventType, data) => {
      if (eventType === 'aiChunk' && !ev.sender.isDestroyed()) {
        ev.sender.send(`app:aiChunk:${payload.reqId}`, data)
      }
    })
  })

  ipcMain.handle(
    'app:sync',
    async (
      ev,
      payload: {
        op: 'upsert' | 'list' | 'remove' | 'pull' | 'push'
        table?: string
        recordId?: string
        data?: Record<string, unknown>
      },
    ) => {
      const appId = webContentsToAppId.get(ev.sender.id)
      if (!appId) throw new Error('Unknown app window')
      return callWorker(`sync.${payload.op}`, {
        appId,
        table: payload.table,
        recordId: payload.recordId,
        data: payload.data,
      })
    },
  )

  ipcMain.handle('app:getAuthState', async () => {
    const token = getActivePlatformToken()
    return {
      signedIn: Boolean(token),
      user: currentAuthUser ?? undefined,
      profileId: currentProfileId,
      cloudUrl,
      token,
    }
  })

  ipcMain.handle('app:pickWorkspace', async (ev) => {
    const appId = webContentsToAppId.get(ev.sender.id)
    if (!appId) throw new Error('Unknown app window')
    const res = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    if (res.canceled || !res.filePaths[0]) return null
    await callWorker('permissions.grantWorkspace', { appId, dirPath: res.filePaths[0] })
    return res.filePaths[0]
  })

  ipcMain.handle('app:pickMediaFile', async (ev) => {
    const appId = webContentsToAppId.get(ev.sender.id)
    if (!appId) throw new Error('Unknown app window')
    const parentWin = appWindows.get(appId) ?? shellWindow ?? undefined
    const res = await dialog.showOpenDialog(parentWin!, {
      properties: ['openFile'],
      filters: [
        {
          name: '音视频文件',
          extensions: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'mp4', 'mov', 'webm'],
        },
      ],
    })
    if (res.canceled || !res.filePaths[0]) return null

    const srcPath = res.filePaths[0]
    let grants = (await callWorker('permissions.list', { appId })) as { workspaces: string[] }
    if (grants.workspaces.length === 0) {
      const defaultWs = path.join(rootDir, 'profiles', currentProfileId, 'workspaces', appId)
      fs.mkdirSync(defaultWs, { recursive: true })
      await callWorker('permissions.grantWorkspace', { appId, dirPath: defaultWs })
      grants = { workspaces: [defaultWs] }
    }

    const wsRoot = grants.workspaces[0]!
    const parsed = path.parse(srcPath)
    const safeStem = parsed.name.replace(/[^\w\u4e00-\u9fa5.-]+/g, '_') || 'media'
    let destName = `${safeStem}${parsed.ext}`
    let destPath = path.join(wsRoot, destName)
    let counter = 1
    while (fs.existsSync(destPath)) {
      destName = `${safeStem}-${counter}${parsed.ext}`
      destPath = path.join(wsRoot, destName)
      counter++
    }
    fs.copyFileSync(srcPath, destPath)
    const stat = fs.statSync(destPath)
    return {
      fileName: destName,
      sizeBytes: stat.size,
      mediaUrl: `okayapp-media://${appId}/file?path=${encodeURIComponent(destPath)}`,
    }
  })

  ipcMain.handle('app:revealInFinder', async (ev, fileName: string) => {
    const appId = webContentsToAppId.get(ev.sender.id)
    if (!appId) throw new Error('Unknown app window')
    const { resolvedPath } = (await callWorker('permissions.resolveWorkspacePath', {
      appId,
      targetPath: fileName,
    })) as { resolvedPath: string }
    if (fs.existsSync(resolvedPath)) {
      shell.showItemInFolder(resolvedPath)
    }
  })
}

async function createShellWindow(): Promise<void> {
  shellWindow = new BrowserWindow({
    width: 1180,
    height: 724,
    minWidth: 940,
    minHeight: 620,
    title: 'App Store',
    backgroundColor: '#ffffff',
    ...(process.platform === 'darwin'
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 20, y: 20 },
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload-shell.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  const devUrl = process.env.VITE_SHELL_URL
  if (devUrl) {
    await shellWindow.loadURL(devUrl)
  } else {
    const distHtml = path.resolve(__dirname, '../../dist-shell/index.html')
    await shellWindow.loadFile(distHtml)
  }
}

async function runSmokeTest(): Promise<void> {
  const failSafe = setTimeout(() => {
    console.error('[smoke] Timed out after 25s')
    app.exit(1)
  }, 25_000)

  let win: BrowserWindow | null = null
  const smokeWs = fs.mkdtempSync(path.join(os.tmpdir(), 'okaybase-smoke-ws-'))
  try {
    const pkgDir =
      process.env.OKAYBASE_SMOKE_PKG ??
      path.resolve(__dirname, '../../../demo-app/dist-okpkg')

    const installRes = (await callWorker('packages.installFromLocalDir', { pkgDir })) as {
      appId: string
      version: string
    }
    await callWorker('permissions.grantWorkspace', {
      appId: installRes.appId,
      dirPath: smokeWs,
    })

    win = await launchIsolatedAppWindow(installRes.appId, false)

    const result = (await win.webContents.executeJavaScript(
      `window.__OKAYBASE_BRIDGE__.invokeLocalFn('smokeEcho', { message: 'electron-ipc-smoke-ok' })`,
    )) as { echoed: string; writtenTo: string; appId: string }

    if (result?.echoed !== 'electron-ipc-smoke-ok') {
      throw new Error(`Unexpected smoke result: ${JSON.stringify(result)}`)
    }
    const diskFile = path.join(smokeWs, 'smoke-echo.txt')
    if (!fs.existsSync(diskFile) || fs.readFileSync(diskFile, 'utf8') !== 'electron-ipc-smoke-ok') {
      throw new Error('Smoke file not written inside authorized workspace')
    }

    console.log(
      `[smoke] PASS: app=${installRes.appId}@${installRes.version} echoed=${result.echoed} writtenTo=${diskFile}`,
    )
    clearTimeout(failSafe)
    if (worker) {
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 1000)
        worker!.once('exit', () => {
          clearTimeout(t)
          resolve()
        })
        worker!.postMessage({ kind: 'exit' })
      })
    }
    try {
      fs.rmSync(smokeWs, { recursive: true, force: true })
    } catch {
      // ignore temp cleanup errors on exit
    }
    app.exit(0)
  } catch (err) {
    clearTimeout(failSafe)
    console.error('[smoke] FAIL:', err)
    try {
      worker?.kill()
    } catch {
      // ignore
    }
    try {
      fs.rmSync(smokeWs, { recursive: true, force: true })
      fs.rmSync(rootDir, { recursive: true, force: true })
    } catch {
      // ignore
    }
    app.exit(1)
  }
}

const screenshotDir = process.env.OKAYBASE_SCREENSHOT_DIR

async function runScreenshotCapture(outDir: string): Promise<void> {
  fs.mkdirSync(outDir, { recursive: true })
  const saveShot = async (win: BrowserWindow, fileName: string) => {
    const img = await win.webContents.capturePage()
    fs.writeFileSync(path.join(outDir, fileName), img.toPNG())
  }
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

  try {
    await wait(2000)
    if (shellWindow && !shellWindow.isDestroyed()) {
      await shellWindow.webContents.executeJavaScript(`
        new Promise((resolve) => {
          const tick = () => {
            if (document.querySelector('[data-testid="nav-discover"]') && document.querySelector('.hero-stage')) resolve(true);
            else setTimeout(tick, 100);
          };
          tick();
          setTimeout(() => resolve(false), 5000);
        })
      `).catch(() => {})
      await wait(350)
      await saveShot(shellWindow, 'okay-explore.png')

      await shellWindow.webContents.executeJavaScript(
        `document.querySelector('[data-testid="nav-develop"]')?.click()`,
      )
      await wait(450)
      await saveShot(shellWindow, 'okay-develop.png')

      await shellWindow.webContents.executeJavaScript(
        `document.querySelector('[data-testid="nav-categories"]')?.click()`,
      )
      await wait(450)
      await saveShot(shellWindow, 'okay-categories.png')

      await shellWindow.webContents.executeJavaScript(
        `document.querySelector('[data-testid="nav-updates"]')?.click()`,
      )
      await wait(450)
      await saveShot(shellWindow, 'okay-updates.png')

      await shellWindow.webContents.executeJavaScript(
        `document.querySelector('[data-testid="nav-discover"]')?.click()`,
      )
      await wait(250)
      await shellWindow.webContents.executeJavaScript(
        `document.querySelector('[data-testid="app-card-claude-desktop"], [data-testid="award-claude-desktop"], [data-testid="app-row-claude-desktop"]')?.click()`,
      )
      await wait(550)
      await saveShot(shellWindow, 'okay-detail.png')
      await shellWindow.webContents.executeJavaScript(`
        (() => {
          const el = document.querySelector('.main-canvas');
          if (el) el.scrollTop = el.scrollHeight - el.clientHeight;
        })()
      `)
      await wait(450)
      await saveShot(shellWindow, 'okay-detail-scrolled.png')
    }

    if (process.env.OKAYBASE_COMPARE_ONLY === '1') {
      return
    }

    const webUrl = process.env.OKAYBASE_WEB_URL
    if (webUrl) {
      const webWin = new BrowserWindow({
        width: 1280,
        height: 820,
        show: true,
        backgroundColor: '#ffffff',
      })
      await webWin.loadURL(webUrl)
      await wait(1600)
      await webWin.webContents.executeJavaScript(`window.getSelection()?.removeAllRanges()`).catch(() => {})
      await wait(150)
      await saveShot(webWin, '05-web-home.png')

      await webWin.webContents.executeJavaScript(`window.location.hash = '#store'`)
      await wait(800)
      await saveShot(webWin, '06-web-store.png')

      await webWin.webContents.executeJavaScript(`window.location.hash = '#compare'`)
      await wait(600)
      await saveShot(webWin, '07-web-compare.png')

      await webWin.webContents.executeJavaScript(`window.location.hash = '#docs'`)
      await wait(600)
      await saveShot(webWin, '08-web-docs.png')

      await webWin.webContents.executeJavaScript(`window.location.hash = '#account'`)
      await wait(600)
      await saveShot(webWin, '09-web-account.png')
      webWin.close()
    }

    const ensureInstalled = async (appId: string, fallbackLocalDir: string) => {
      try {
        await callWorker('packages.getActive', { appId })
      } catch {
        try {
          await callWorker('packages.installFromRegistry', { appId, cloudUrl })
        } catch {
          await callWorker('packages.installFromLocalDir', { pkgDir: fallbackLocalDir })
        }
      }
    }

    await ensureInstalled('media-ai-studio', path.resolve(__dirname, '../../../demo-app/dist-okpkg'))
    const mediaWin = await launchIsolatedAppWindow('media-ai-studio', true)
    await wait(1400)
    // Generate sample clip so screenshot showcases live active workspace state too
    await mediaWin.webContents.executeJavaScript(
      `document.querySelector('[data-testid="btn-demo-clip"]')?.click()`,
    ).catch(() => {})
    await wait(1500)
    await saveShot(mediaWin, '03-media-studio.png')

    await ensureInstalled('py-agent-studio', path.resolve(__dirname, '../../../py-notebook/dist-okpkg'))
    const pyWin = await launchIsolatedAppWindow('py-agent-studio', true)
    await wait(1200)
    await pyWin.webContents.executeJavaScript(
      `document.querySelector('[data-testid="btn-run-py"]')?.click()`,
    ).catch(() => {})
    await wait(2400)
    await saveShot(pyWin, '04-py-studio.png')
  } finally {
    if (worker) {
      worker.postMessage({ kind: 'exit' })
      await wait(400)
    }
    app.exit(0)
  }
}

function setNativeAppMenu(displayName: string): void {
  if (process.platform !== 'darwin') return
  const menu = Menu.buildFromTemplate([
    {
      label: displayName,
      submenu: [
        { role: 'about', label: `关于 ${displayName}` },
        { type: 'separator' },
        { role: 'hide', label: `隐藏 ${displayName}` },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: `退出 ${displayName}` },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '拷贝' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { role: 'close', label: '关闭窗口' },
      ],
    },
  ])
  Menu.setApplicationMenu(menu)
}

if (!isSmoke && !process.env.OKAYBASE_INSTALL_STORE_ONLY && !process.env.OKAYBASE_SCREENSHOT_DIR) {
  const gotLock = app.requestSingleInstanceLock()
  if (!gotLock) {
    app.quit()
  } else {
    app.on('second-instance', () => {
      if (standaloneConfig?.mode === 'standalone-app' && standaloneConfig.appId) {
        const win = appWindows.get(standaloneConfig.appId)
        if (win && !win.isDestroyed()) {
          if (win.isMinimized()) win.restore()
          win.focus()
        }
      } else if (shellWindow && !shellWindow.isDestroyed()) {
        if (shellWindow.isMinimized()) shellWindow.restore()
        shellWindow.focus()
      }
    })
  }
}

app.whenReady().then(async () => {
  await startRuntimeWorker()
  if (!isSmoke) {
    try {
      app.setAsDefaultProtocolClient('okaybase')
    } catch {
      // ignore if dev runner cannot register
    }
    registerProtocols()
  }
  registerIpc()

  if (isSmoke) {
    setImmediate(() => void runSmokeTest())
  } else if (process.env.OKAYBASE_INSTALL_STORE_ONLY === '1') {
    try {
      const res = await installNativeApp({
        mode: 'store',
        appId: 'okaybase-store',
        name: 'OkayBase App Store',
        version: '1.0.0',
        rootDir,
        cloudUrl,
        hostBuildDir: __dirname,
      })
      console.log(`[install-store] Installed ${res.bundlePath}`)
      if (worker) worker.postMessage({ kind: 'exit' })
      app.exit(0)
    } catch (err) {
      console.error('[install-store] Failed:', err)
      if (worker) worker.postMessage({ kind: 'exit' })
      app.exit(1)
    }
  } else if (process.env.OKAYBASE_INSTALL_APP_ONLY) {
    try {
      const targetId = process.env.OKAYBASE_INSTALL_APP_ONLY
      await callWorker('packages.installFromRegistry', { appId: targetId, cloudUrl })
      const pkg = (await callWorker('packages.getActive', { appId: targetId })) as {
        manifest: { name: string; version: string; accentColor?: string }
      }
      const res = await installNativeApp({
        mode: 'standalone-app',
        appId: targetId,
        name: pkg.manifest.name,
        version: pkg.manifest.version,
        accentColor: pkg.manifest.accentColor,
        rootDir,
        cloudUrl,
        hostBuildDir: __dirname,
      })
      console.log(`[install-app] Installed ${res.bundlePath}`)
      if (worker) worker.postMessage({ kind: 'exit' })
      app.exit(0)
    } catch (err) {
      console.error('[install-app] Failed:', err)
      if (worker) worker.postMessage({ kind: 'exit' })
      app.exit(1)
    }
  } else if (standaloneConfig?.mode === 'standalone-app' && standaloneConfig.appId) {
    setNativeAppMenu(standaloneConfig.name)
    await launchIsolatedAppWindow(standaloneConfig.appId, true)
  } else {
    setNativeAppMenu('OkayBase App Store')
    await createShellWindow()
    if (screenshotDir) {
      setImmediate(() => void runScreenshotCapture(screenshotDir))
    }
  }
})

app.on('open-url', (ev, rawUrl) => {
  ev.preventDefault()
  try {
    const u = new URL(rawUrl)
    const appId = u.pathname.replace(/^\/+/, '') || u.hostname
    if (appId && shellWindow && !shellWindow.isDestroyed()) {
      shellWindow.show()
      shellWindow.focus()
      shellWindow.webContents.send('host:deepLink', { appId })
    }
  } catch {
    // ignore malformed url
  }
})

app.on('activate', () => {
  if (isSmoke || process.env.OKAYBASE_INSTALL_STORE_ONLY === '1') return
  if (standaloneConfig?.mode === 'standalone-app' && standaloneConfig.appId) {
    if (!appWindows.has(standaloneConfig.appId)) {
      void launchIsolatedAppWindow(standaloneConfig.appId, true)
    }
  } else if (!shellWindow || shellWindow.isDestroyed()) {
    void createShellWindow()
  }
})

app.on('window-all-closed', () => {
  if (!isSmoke && process.platform !== 'darwin') {
    app.quit()
  }
})
