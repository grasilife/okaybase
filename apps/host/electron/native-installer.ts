import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { promisify } from 'node:util'
import { BrowserWindow } from 'electron'

const execFileAsync = promisify(execFile)
const localRequire = createRequire(__filename)

export interface StandaloneAppConfig {
  mode: 'store' | 'standalone-app'
  appId: string
  name: string
  version: string
  rootDir: string
  cloudUrl: string
}

export interface NativeAppRecord {
  appId: string
  name: string
  version: string
  bundlePath: string
  installedAt: string
}

export function getApplicationsDir(): string {
  try {
    fs.accessSync('/Applications', fs.constants.W_OK)
    return '/Applications'
  } catch {
    return path.join(os.homedir(), 'Applications')
  }
}

export function sanitizeBundleName(name: string): string {
  return name.replace(/[/:\\]/g, '-').trim() || 'OkayBase App'
}

export function getAppBundlePath(name: string): string {
  return path.join(getApplicationsDir(), `${sanitizeBundleName(name)}.app`)
}

function getNativeStatePath(rootDir: string): string {
  return path.join(rootDir, 'state', 'native-apps.json')
}

export function getNativeInstallMap(rootDir: string): Record<string, NativeAppRecord> {
  const filePath = getNativeStatePath(rootDir)
  if (!fs.existsSync(filePath)) return {}
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, NativeAppRecord>
    const valid: Record<string, NativeAppRecord> = {}
    for (const [appId, rec] of Object.entries(raw)) {
      if (rec?.bundlePath && fs.existsSync(rec.bundlePath)) {
        valid[appId] = rec
      }
    }
    return valid
  } catch {
    return {}
  }
}

function saveNativeInstallMap(rootDir: string, map: Record<string, NativeAppRecord>): void {
  const filePath = getNativeStatePath(rootDir)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp-${randomUUID()}`
  fs.writeFileSync(tmp, JSON.stringify(map, null, 2), 'utf8')
  fs.renameSync(tmp, filePath)
}

export function getAppIconSvg(appId: string, name: string, accentColor?: string): string {
  if (appId === 'okaybase-store') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
      <defs>
        <linearGradient id="bg" x1="70" y1="30" x2="440" y2="490" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#38BDF8"/>
          <stop offset="55%" stop-color="#007AFF"/>
          <stop offset="100%" stop-color="#1D4ED8"/>
        </linearGradient>
      </defs>
      <rect x="32" y="32" width="448" height="448" rx="102" fill="url(#bg)"/>
      <path d="M256 124L154 344" stroke="#FFFFFF" stroke-width="36" stroke-linecap="round"/>
      <path d="M256 124L358 344" stroke="#FFFFFF" stroke-width="36" stroke-linecap="round"/>
      <path d="M132 292H380" stroke="#FFFFFF" stroke-width="36" stroke-linecap="round"/>
      <path d="M188 372H324" stroke="#BAE6FD" stroke-width="24" stroke-linecap="round"/>
    </svg>`
  }

  if (appId === 'media-ai-studio') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
      <defs>
        <linearGradient id="bg" x1="70" y1="30" x2="440" y2="490" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#0EA5E9"/>
          <stop offset="52%" stop-color="#2563EB"/>
          <stop offset="100%" stop-color="#3730A3"/>
        </linearGradient>
      </defs>
      <rect x="32" y="32" width="448" height="448" rx="102" fill="url(#bg)"/>
      <rect x="116" y="210" width="38" height="92" rx="19" fill="#FFFFFF" fill-opacity="0.88"/>
      <rect x="176" y="142" width="38" height="228" rx="19" fill="#FFFFFF"/>
      <rect x="237" y="176" width="38" height="160" rx="19" fill="#BAE6FD"/>
      <rect x="298" y="118" width="38" height="276" rx="19" fill="#FFFFFF"/>
      <rect x="358" y="192" width="38" height="128" rx="19" fill="#FFFFFF" fill-opacity="0.84"/>
    </svg>`
  }

  if (appId === 'py-agent-studio') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
      <defs>
        <linearGradient id="bg" x1="70" y1="30" x2="440" y2="490" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#6366F1"/>
          <stop offset="55%" stop-color="#7C3AED"/>
          <stop offset="100%" stop-color="#A21CAF"/>
        </linearGradient>
      </defs>
      <rect x="32" y="32" width="448" height="448" rx="102" fill="url(#bg)"/>
      <rect x="108" y="128" width="296" height="256" rx="48" fill="#0F172A" fill-opacity="0.34" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="8"/>
      <path d="M168 212L218 256L168 300" stroke="#FFFFFF" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="240" y="286" width="98" height="24" rx="12" fill="#FDE68A"/>
    </svg>`
  }

  const bg = accentColor ?? '#007AFF'
  const letter = (name || appId).slice(0, 1).toUpperCase()
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
    <rect x="32" y="32" width="448" height="448" rx="102" fill="${bg}"/>
    <text x="256" y="316" text-anchor="middle" font-family="-apple-system, Helvetica Neue, sans-serif" font-size="220" font-weight="700" fill="#FFFFFF">${letter}</text>
  </svg>`
}

async function svgToPngBuffer(svg: string): Promise<Buffer> {
  const b64 = Buffer.from(svg, 'utf8').toString('base64')
  const win = new BrowserWindow({
    width: 512,
    height: 512,
    show: false,
    transparent: true,
    frame: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
    },
  })

  try {
    await win.loadURL('about:blank')
    const dataUrl = (await win.webContents.executeJavaScript(`
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 1024;
          canvas.height = 1024;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, 1024, 1024);
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => reject(new Error('Failed to render SVG icon'));
        img.src = 'data:image/svg+xml;base64,${b64}';
      })
    `)) as string
    const base64Png = dataUrl.replace(/^data:image\/png;base64,/, '')
    return Buffer.from(base64Png, 'base64')
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}

async function buildIcnsFromSvg(svg: string, outIcnsPath: string): Promise<void> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'okaybase-icns-'))
  try {
    const masterPng = path.join(tmpDir, 'master.png')
    fs.writeFileSync(masterPng, await svgToPngBuffer(svg))

    const iconsetDir = path.join(tmpDir, 'AppIcon.iconset')
    fs.mkdirSync(iconsetDir, { recursive: true })

    const sizes: Array<[number, string]> = [
      [16, 'icon_16x16.png'],
      [32, 'icon_16x16@2x.png'],
      [32, 'icon_32x32.png'],
      [64, 'icon_32x32@2x.png'],
      [128, 'icon_128x128.png'],
      [256, 'icon_128x128@2x.png'],
      [256, 'icon_256x256.png'],
      [512, 'icon_256x256@2x.png'],
      [512, 'icon_512x512.png'],
      [1024, 'icon_512x512@2x.png'],
    ]

    await Promise.all(
      sizes.map(([px, fileName]) =>
        execFileAsync('/usr/bin/sips', [
          '-z',
          String(px),
          String(px),
          masterPng,
          '--out',
          path.join(iconsetDir, fileName),
        ]),
      ),
    )

    fs.mkdirSync(path.dirname(outIcnsPath), { recursive: true })
    await execFileAsync('/usr/bin/iconutil', ['-c', 'icns', iconsetDir, '-o', outIcnsPath])
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function getCurrentElectronAppBundle(): string {
  // process.execPath is <Bundle>.app/Contents/MacOS/<Executable>
  const bundle = path.resolve(process.execPath, '../../..')
  if (!bundle.endsWith('.app') || !fs.existsSync(bundle)) {
    throw new Error(`Cannot locate current Electron .app bundle from ${process.execPath}`)
  }
  return bundle
}

async function copyAppClone(src: string, dest: string): Promise<void> {
  fs.rmSync(dest, { recursive: true, force: true })
  try {
    await execFileAsync('/bin/cp', ['-cR', src, dest])
  } catch {
    await execFileAsync('/bin/cp', ['-R', src, dest])
  }
}

async function ensureBaseTemplateApp(rootDir: string, hostBuildDir: string): Promise<string> {
  const templatesDir = path.join(rootDir, 'templates')
  fs.mkdirSync(templatesDir, { recursive: true })
  const baseApp = path.join(templatesDir, 'BaseHost.app')

  if (!fs.existsSync(baseApp)) {
    // Wait: if we are currently running FROM a previously customized .app (e.g. OkayBase App Store.app),
    // it still contains the valid Electron binaries & Frameworks!
    await copyAppClone(getCurrentElectronAppBundle(), baseApp)
    // Never inherit standalone-app.json into the base template
    fs.rmSync(path.join(baseApp, 'Contents/Resources/standalone-app.json'), { force: true })
  }

  const defaultAsar = path.join(baseApp, 'Contents/Resources/default_app.asar')
  if (fs.existsSync(defaultAsar)) {
    fs.rmSync(defaultAsar, { recursive: true, force: true })
  }

  const appDir = path.join(baseApp, 'Contents/Resources/app')
  fs.mkdirSync(path.join(appDir, '.vite/build'), { recursive: true })

  fs.writeFileSync(
    path.join(appDir, 'package.json'),
    JSON.stringify(
      {
        name: 'okaybase-host-runtime',
        version: '1.0.0',
        private: true,
        type: 'module',
        main: '.vite/build/main.cjs',
      },
      null,
      2,
    ),
    'utf8',
  )

  for (const fileName of ['main.cjs', 'preload-shell.cjs', 'preload-app.cjs', 'runtime-worker.mjs']) {
    const src = path.join(hostBuildDir, fileName)
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(appDir, '.vite/build', fileName))
    }
  }

  const shellDistSrc = path.resolve(hostBuildDir, '../../dist-shell')
  if (fs.existsSync(shellDistSrc)) {
    const shellDistDest = path.join(appDir, 'dist-shell')
    fs.rmSync(shellDistDest, { recursive: true, force: true })
    fs.cpSync(shellDistSrc, shellDistDest, { recursive: true, dereference: true })
  }

  const pgliteDest = path.join(appDir, 'node_modules/@electric-sql/pglite')
  if (!fs.existsSync(path.join(pgliteDest, 'package.json'))) {
    const pgliteEntry = localRequire.resolve('@electric-sql/pglite')
    const pgliteRealDir = fs.realpathSync(path.resolve(path.dirname(pgliteEntry), '..'))
    fs.mkdirSync(path.dirname(pgliteDest), { recursive: true })
    fs.cpSync(pgliteRealDir, pgliteDest, { recursive: true, dereference: true })
  }

  return baseApp
}

export async function installNativeApp(opts: {
  mode: 'store' | 'standalone-app'
  appId: string
  name: string
  version: string
  accentColor?: string
  rootDir: string
  cloudUrl: string
  hostBuildDir: string
}): Promise<{ bundlePath: string }> {
  if (process.platform !== 'darwin') {
    throw new Error('Native .app installation currently targets macOS')
  }

  const appsDir = getApplicationsDir()
  fs.mkdirSync(appsDir, { recursive: true })

  const baseApp = await ensureBaseTemplateApp(opts.rootDir, opts.hostBuildDir)
  const targetApp = getAppBundlePath(opts.name)
  const stagingApp = path.join(appsDir, `.staging-${opts.appId}-${randomUUID()}.app`)

  try {
    await copyAppClone(baseApp, stagingApp)

    const resourcesDir = path.join(stagingApp, 'Contents/Resources')
    const oldElectronIcon = path.join(resourcesDir, 'electron.icns')
    if (fs.existsSync(oldElectronIcon)) {
      fs.rmSync(oldElectronIcon, { force: true })
    }

    const svg = getAppIconSvg(opts.appId, opts.name, opts.accentColor)
    await buildIcnsFromSvg(svg, path.join(resourcesDir, 'AppIcon.icns'))

    const config: StandaloneAppConfig = {
      mode: opts.mode,
      appId: opts.appId,
      name: opts.name,
      version: opts.version,
      rootDir: opts.rootDir,
      cloudUrl: opts.cloudUrl,
    }
    fs.writeFileSync(
      path.join(resourcesDir, 'standalone-app.json'),
      JSON.stringify(config, null, 2),
      'utf8',
    )

    const infoPlist = path.join(stagingApp, 'Contents/Info.plist')
    const bundleId =
      opts.mode === 'store'
        ? 'ai.okaybase.store'
        : `ai.okaybase.app.${opts.appId.replace(/[^a-zA-Z0-9.-]/g, '-')}`

    const plistReplacements: Array<[string, string]> = [
      ['CFBundleName', opts.name],
      ['CFBundleDisplayName', opts.name],
      ['CFBundleIdentifier', bundleId],
      ['CFBundleIconFile', 'AppIcon.icns'],
      ['CFBundleVersion', opts.version],
      ['CFBundleShortVersionString', opts.version],
    ]
    for (const [key, val] of plistReplacements) {
      await execFileAsync('/usr/bin/plutil', ['-replace', key, '-string', val, infoPlist])
    }

    await execFileAsync('/usr/bin/xattr', ['-cr', stagingApp]).catch(() => {})
    await execFileAsync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', stagingApp])

    if (fs.existsSync(targetApp)) {
      fs.rmSync(targetApp, { recursive: true, force: true })
    }
    fs.renameSync(stagingApp, targetApp)

    // Avoid duplicate Spotlight/LaunchServices copies if previously installed in ~/Applications
    if (appsDir === '/Applications') {
      const legacyUserCopy = path.join(os.homedir(), 'Applications', path.basename(targetApp))
      if (fs.existsSync(legacyUserCopy)) {
        fs.rmSync(legacyUserCopy, { recursive: true, force: true })
      }
    }

    const lsregister =
      '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
    if (fs.existsSync(lsregister)) {
      await execFileAsync(lsregister, ['-f', targetApp]).catch(() => {})
    }

    if (opts.mode === 'standalone-app') {
      const map = getNativeInstallMap(opts.rootDir)
      map[opts.appId] = {
        appId: opts.appId,
        name: opts.name,
        version: opts.version,
        bundlePath: targetApp,
        installedAt: new Date().toISOString(),
      }
      saveNativeInstallMap(opts.rootDir, map)
    }

    return { bundlePath: targetApp }
  } catch (err) {
    fs.rmSync(stagingApp, { recursive: true, force: true })
    throw err
  }
}

export function uninstallNativeApp(rootDir: string, appId: string): void {
  const map = getNativeInstallMap(rootDir)
  const rec = map[appId]
  if (rec?.bundlePath && fs.existsSync(rec.bundlePath)) {
    fs.rmSync(rec.bundlePath, { recursive: true, force: true })
  }
  delete map[appId]
  saveNativeInstallMap(rootDir, map)
}

export async function launchNativeApp(bundlePath: string): Promise<void> {
  await execFileAsync('/usr/bin/open', ['-a', bundlePath])
}
