import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { shell } from 'electron'

const execFileAsync = promisify(execFile)

export interface ExternalPlatformSpec {
  kind: 'dmg' | 'zip' | 'pkg' | 'exe' | 'msi' | 'cli' | 'webpage'
  url: string
  installCommand?: string
  sha256?: string
  sizeLabel?: string
  minOs?: string
  bundleName?: string
  cliBin?: string
}

export interface DetectedExternalApp {
  installed: boolean
  path?: string
  kind?: 'app' | 'cli'
  removable?: boolean
}

export interface InstallProgressEvent {
  appId: string
  phase: 'downloading' | 'extracting' | 'installing' | 'done' | 'error'
  percent: number
  message: string
}

const activeDownloads = new Map<string, AbortController>()

function getEnrichedSearchDirs(): string[] {
  const envDirs = (process.env.PATH ?? '').split(':').filter(Boolean)
  const fixed = [
    '/opt/homebrew/bin',
    '/usr/local/bin',
    path.join(os.homedir(), '.local/bin'),
    path.join(os.homedir(), '.npm-global/bin'),
    path.join(os.homedir(), '.volta/bin'),
    '/usr/bin',
    '/bin',
  ]
  return Array.from(new Set([...fixed, ...envDirs]))
}

function findBinaryInPath(binName: string): string | null {
  for (const dir of getEnrichedSearchDirs()) {
    const candidate = path.join(dir, binName)
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return null
}

function findBundleDir(rootDir: string, depth = 0): string | null {
  if (depth > 2 || !fs.existsSync(rootDir)) return null
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('__MACOSX')) continue
    const full = path.join(rootDir, entry.name)
    if (entry.name.endsWith('.app')) return full
    const nested = findBundleDir(full, depth + 1)
    if (nested) return nested
  }
  return null
}

function getWritableApplicationsDir(): string {
  try {
    fs.accessSync('/Applications', fs.constants.W_OK)
    return '/Applications'
  } catch {
    return path.join(os.homedir(), 'Applications')
  }
}

function getExternalStatePath(rootDir: string): string {
  return path.join(rootDir, 'state', 'external-apps.json')
}

function recordExternalInstall(rootDir: string, bundlePath: string): void {
  const filePath = getExternalStatePath(rootDir)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  let list: string[] = []
  if (fs.existsSync(filePath)) {
    try {
      list = JSON.parse(fs.readFileSync(filePath, 'utf8')) as string[]
    } catch {
      list = []
    }
  }
  if (!list.includes(bundlePath)) {
    list.push(bundlePath)
    fs.writeFileSync(filePath, JSON.stringify(list, null, 2), 'utf8')
  }
}

export function detectExternalApps(
  items: Array<{ appId: string; macos?: ExternalPlatformSpec }>,
): Record<string, DetectedExternalApp> {
  const result: Record<string, DetectedExternalApp> = {}
  const userAppsDir = path.join(os.homedir(), 'Applications')
  const systemAppsDir = '/Applications'

  for (const item of items) {
    const mac = item.macos
    if (!mac) {
      result[item.appId] = { installed: false }
      continue
    }

    if (mac.bundleName) {
      const sysPath = path.join(systemAppsDir, mac.bundleName)
      if (fs.existsSync(sysPath)) {
        result[item.appId] = { installed: true, path: sysPath, kind: 'app', removable: true }
        continue
      }
      const userPath = path.join(userAppsDir, mac.bundleName)
      if (fs.existsSync(userPath)) {
        result[item.appId] = { installed: true, path: userPath, kind: 'app', removable: true }
        continue
      }
    }

    if (mac.cliBin) {
      const binPath = findBinaryInPath(mac.cliBin)
      if (binPath) {
        result[item.appId] = { installed: true, path: binPath, kind: 'cli', removable: false }
        continue
      }
    }

    result[item.appId] = { installed: false }
  }

  return result
}

export function cancelExternalInstall(appId: string): void {
  const ctrl = activeDownloads.get(appId)
  if (ctrl) {
    ctrl.abort()
    activeDownloads.delete(appId)
  }
}

async function downloadToCache(
  url: string,
  cacheFile: string,
  appId: string,
  onProgress: (ev: InstallProgressEvent) => void,
): Promise<void> {
  if (fs.existsSync(cacheFile) && fs.statSync(cacheFile).size > 1024 * 64) {
    onProgress({
      appId,
      phase: 'downloading',
      percent: 100,
      message: '复用本地缓存安装包',
    })
    return
  }

  fs.mkdirSync(path.dirname(cacheFile), { recursive: true })
  const tmpFile = `${cacheFile}.part-${randomUUID()}`
  const ctrl = new AbortController()
  activeDownloads.set(appId, ctrl)

  try {
    const resp = await fetch(url, { redirect: 'follow', signal: ctrl.signal })
    if (!resp.ok || !resp.body) {
      throw new Error(`下载失败 (HTTP ${resp.status})`)
    }
    const total = Number(resp.headers.get('content-length') ?? 0)
    const reader = resp.body.getReader()
    const stream = fs.createWriteStream(tmpFile)
    let received = 0

    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        if (value) {
          stream.write(Buffer.from(value))
          received += value.byteLength
          const pct = total > 0 ? Math.min(82, Math.round((received / total) * 82)) : 45
          onProgress({
            appId,
            phase: 'downloading',
            percent: pct,
            message:
              total > 0
                ? `正在下载 (${(received / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB)`
                : `正在下载 ${(received / 1048576).toFixed(1)} MB…`,
          })
        }
      }
    } finally {
      await new Promise<void>((resolve) => stream.end(resolve))
    }

    fs.renameSync(tmpFile, cacheFile)
  } catch (err) {
    fs.rmSync(tmpFile, { force: true })
    throw err
  } finally {
    activeDownloads.delete(appId)
  }
}

export async function installExternalApp(
  opts: {
    appId: string
    name: string
    version: string
    macos?: ExternalPlatformSpec
  },
  rootDir: string,
  onProgress: (ev: InstallProgressEvent) => void,
): Promise<{ mode: 'installed' | 'opened-browser' | 'cli-installed'; path?: string; url?: string }> {
  const mac = opts.macos
  if (!mac) {
    throw new Error(`${opts.name} 暂未提供 macOS 安装源`)
  }

  if (mac.kind === 'webpage' || mac.kind === 'pkg') {
    await shell.openExternal(mac.url)
    return { mode: 'opened-browser', url: mac.url }
  }

  if (mac.kind === 'cli') {
    onProgress({ appId: opts.appId, phase: 'installing', percent: 35, message: '正在全局安装命令行工具…' })
    const cmd = mac.installCommand ?? ''
    const match = cmd.match(/^npm\s+install\s+-g\s+([^\s;|&]+)$/)
    const npmBin = findBinaryInPath('npm')
    if (match && npmBin) {
      await execFileAsync(npmBin, ['install', '-g', match[1]!], {
        env: { ...process.env, PATH: getEnrichedSearchDirs().join(':') },
      })
      const binPath = mac.cliBin ? findBinaryInPath(mac.cliBin) : undefined
      onProgress({ appId: opts.appId, phase: 'done', percent: 100, message: '命令行工具安装完成' })
      return { mode: 'cli-installed', path: binPath ?? undefined }
    }
    await shell.openExternal(mac.url)
    return { mode: 'opened-browser', url: mac.url }
  }

  const ext = mac.kind === 'dmg' ? 'dmg' : 'zip'
  const cacheFile = path.join(rootDir, 'cache', 'downloads', `${opts.appId}-${opts.version}.${ext}`)
  await downloadToCache(mac.url, cacheFile, opts.appId, onProgress)

  const targetAppsDir = getWritableApplicationsDir()
  fs.mkdirSync(targetAppsDir, { recursive: true })
  const tmpStage = fs.mkdtempSync(path.join(os.tmpdir(), 'okaybase-ext-'))

  try {
    let sourceAppDir: string | null = null

    if (ext === 'zip') {
      onProgress({ appId: opts.appId, phase: 'extracting', percent: 86, message: '正在解压应用包…' })
      await execFileAsync('/usr/bin/ditto', ['-xk', cacheFile, tmpStage])
      sourceAppDir = findBundleDir(tmpStage)
    } else {
      onProgress({ appId: opts.appId, phase: 'extracting', percent: 86, message: '正在挂载镜像并提取应用…' })
      const mountDir = path.join(tmpStage, 'mnt')
      fs.mkdirSync(mountDir, { recursive: true })
      await execFileAsync('/usr/bin/hdiutil', [
        'attach',
        cacheFile,
        '-nobrowse',
        '-readonly',
        '-mountpoint',
        mountDir,
      ])
      try {
        sourceAppDir = findBundleDir(mountDir)
        if (sourceAppDir) {
          const copied = path.join(tmpStage, path.basename(sourceAppDir))
          await execFileAsync('/usr/bin/ditto', [sourceAppDir, copied])
          sourceAppDir = copied
        }
      } finally {
        await execFileAsync('/usr/bin/hdiutil', ['detach', mountDir, '-force']).catch(() => {})
      }
    }

    if (!sourceAppDir) {
      throw new Error('压缩包或镜像中未找到 .app 应用')
    }

    onProgress({ appId: opts.appId, phase: 'installing', percent: 94, message: `正在写入 ${targetAppsDir}…` })
    const destName = mac.bundleName || path.basename(sourceAppDir)
    const destApp = path.join(targetAppsDir, destName)
    fs.rmSync(destApp, { recursive: true, force: true })
    await execFileAsync('/usr/bin/ditto', [sourceAppDir, destApp])
    await execFileAsync('/usr/bin/xattr', ['-cr', destApp]).catch(() => {})

    if (targetAppsDir === '/Applications') {
      const legacyUserCopy = path.join(os.homedir(), 'Applications', destName)
      if (fs.existsSync(legacyUserCopy)) {
        fs.rmSync(legacyUserCopy, { recursive: true, force: true })
      }
    }
    recordExternalInstall(rootDir, destApp)

    const lsregister =
      '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
    if (fs.existsSync(lsregister)) {
      await execFileAsync(lsregister, ['-f', destApp]).catch(() => {})
    }

    onProgress({ appId: opts.appId, phase: 'done', percent: 100, message: `已安装到 ${destName}` })
    return { mode: 'installed', path: destApp }
  } finally {
    fs.rmSync(tmpStage, { recursive: true, force: true })
  }
}

export async function launchExternalApp(detected: DetectedExternalApp): Promise<void> {
  if (!detected.installed || !detected.path) {
    throw new Error('该应用尚未安装在本地')
  }
  if (detected.kind === 'app') {
    await execFileAsync('/usr/bin/open', ['-a', detected.path])
    return
  }
  const cmd = `clear && "${detected.path}" --help; exec $SHELL`
  spawn('/usr/bin/osascript', [
    '-e',
    `tell application "Terminal" to do script ${JSON.stringify(cmd)}`,
    '-e',
    'tell application "Terminal" to activate',
  ], { detached: true, stdio: 'ignore' }).unref()
}

export function uninstallExternalApp(
  detected: DetectedExternalApp,
  rootDir?: string,
): { removed: boolean } {
  const userAppsDir = path.join(os.homedir(), 'Applications')
  let tracked = false
  if (rootDir && detected.path) {
    const filePath = getExternalStatePath(rootDir)
    if (fs.existsSync(filePath)) {
      try {
        const list = JSON.parse(fs.readFileSync(filePath, 'utf8')) as string[]
        tracked = list.includes(detected.path)
      } catch {
        tracked = false
      }
    }
  }
  if (
    detected.kind === 'app' &&
    detected.path &&
    (detected.path.startsWith(userAppsDir) || tracked) &&
    fs.existsSync(detected.path)
  ) {
    fs.rmSync(detected.path, { recursive: true, force: true })
    return { removed: true }
  }
  if (detected.path && fs.existsSync(detected.path)) {
    shell.showItemInFolder(detected.path)
  }
  return { removed: false }
}
