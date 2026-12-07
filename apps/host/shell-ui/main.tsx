import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AppIcon, CategoryBannerGraphic, HeroStageArtwork } from './AppIcons.js'
import {
  CategoriesGridIcon,
  CategorySymbol,
  CheckCircleIcon,
  ChevronLeftIcon,
  HammerIcon,
  PaintbrushIcon,
  PaperplaneIcon,
  RocketIcon,
  SearchIcon,
  ShareIcon,
  StarIcon,
  UpdateTrayIcon,
  XCircleIcon,
} from './SfIcons.js'
import './styles.css'

interface NativeAppRecord {
  appId: string
  name: string
  version: string
  bundlePath: string
  installedAt: string
}

interface DetectedExternal {
  installed: boolean
  path?: string
  kind?: 'app' | 'cli'
  removable?: boolean
}

interface PlatformInstallerSpec {
  kind: 'dmg' | 'zip' | 'pkg' | 'exe' | 'msi' | 'cli' | 'webpage'
  url: string
  installCommand?: string
  sizeLabel?: string
  bundleName?: string
  cliBin?: string
}

interface CatalogApp {
  appId: string
  name: string
  description: string
  listingType: 'okaybase' | 'external'
  tagline?: string
  category?: 'create' | 'develop' | 'agents' | 'utilities'
  accentColor?: string
  features?: string[]
  author?: string
  homepageUrl?: string
  releaseNotes?: string
  screenshots?: string[]
  platforms?: {
    macos?: PlatformInstallerSpec
    windows?: PlatformInstallerSpec
  }
  ratingAvg?: number
  ratingCount?: number
  downloadsCount?: number
  featuredRank?: number
  latestVersion: string
  trust: string
  permissions: string[]
  runtimes: Record<string, unknown>
}

interface InstalledApp {
  appId: string
  currentVersion: string
  history: string[]
  trust: string
  manifest: {
    name: string
    description: string
    tagline?: string
    category?: 'create' | 'develop' | 'agents' | 'utilities'
    accentColor?: string
    features?: string[]
    author?: string
    homepageUrl?: string
    releaseNotes?: string
    screenshots?: string[]
    permissions: string[]
    runtimes: Record<string, unknown>
  }
}

interface ReviewItem {
  id: string
  authorName: string
  rating: number
  title: string
  body: string
  createdAt: string
}

interface ShellBridge {
  call: (method: string, params?: Record<string, unknown>) => Promise<unknown>
  launchApp: (appId: string) => Promise<{ ok: boolean; mode?: string; bundlePath?: string }>
  installApp: (appId: string) => Promise<{ version: string; bundlePath?: string | null }>
  uninstallApp: (appId: string) => Promise<{ ok: boolean }>
  getNativeApps: () => Promise<Record<string, NativeAppRecord>>
  revealPath: (targetPath: string) => Promise<{ ok: boolean }>
  installStoreToApplications: () => Promise<{ bundlePath: string }>
  detectExternalApps: (items: Array<{ appId: string; macos?: PlatformInstallerSpec }>) => Promise<Record<string, DetectedExternal>>
  installExternalApp: (payload: { appId: string; name: string; version: string; macos?: PlatformInstallerSpec }) => Promise<{ mode: string; path?: string; url?: string }>
  cancelInstall: (appId: string) => Promise<void>
  launchExternalApp: (detected: DetectedExternal) => Promise<void>
  uninstallExternalApp: (detected: DetectedExternal) => Promise<{ removed: boolean }>
  openExternalUrl: (url: string) => Promise<void>
  onInstallProgress: (cb: (ev: { appId: string; phase: string; percent: number; message: string }) => void) => () => void
  onDeepLink: (cb: (data: { appId: string }) => void) => () => void
  pickDirectory: () => Promise<string | null>
  getConfig: () => Promise<{ rootDir: string; cloudUrl: string; profileId?: string; user?: { id: string; email: string; name?: string } }>
  getBalance: () => Promise<{ balance: number; reserved: number; available: number } | null>
  setAuthSession: (data: { token: string; user: { id: string; email: string; name?: string } }) => Promise<{ ok: boolean; profileId?: string }>
  signOut: () => Promise<{ ok: boolean; profileId: string }>
}

declare global {
  interface Window {
    okayHostShell: ShellBridge
  }
}

type NavTab = 'discover' | 'create' | 'work' | 'agents' | 'develop' | 'categories' | 'updates' | 'account'

const CATEGORY_LABELS: Record<string, string> = {
  agents: 'AI Agent',
  create: '创作与媒体',
  develop: '软件开发工具',
  utilities: '效率与笔记',
}

const CATEGORY_DIRECTORY = [
  { id: 'agents', label: 'AI Agent', symbol: 'agents', filterCat: 'agents' },
  { id: 'notes', label: '参考与笔记', symbol: 'notes', filterCat: 'utilities' },
  { id: 'utilities', label: '实用工具', symbol: 'utilities', filterCat: 'utilities' },
  { id: 'llm', label: '本地大模型', symbol: 'llm', filterCat: 'agents' },
  { id: 'develop', label: '软件开发工具', symbol: 'devtools', filterCat: 'develop' },
  { id: 'cli', label: '终端与容器', symbol: 'cli', filterCat: 'develop' },
  { id: 'create', label: '摄影与视频', symbol: 'create', filterCat: 'create' },
  { id: 'design', label: '图形与设计', symbol: 'design', filterCat: 'create' },
  { id: 'native', label: 'OkayBase 原生应用', symbol: 'native', filterCat: 'all-native' },
] as const

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function resolveAssetUrl(cloudUrl: string, src: string): string {
  if (/^https?:\/\//i.test(src)) return src
  return `${cloudUrl.replace(/\/$/, '')}${src.startsWith('/') ? src : `/${src}`}`
}

function ProgressRing({ percent, onCancel }: { percent: number; onCancel: (e: React.MouseEvent) => void }) {
  const r = 10
  const circ = 2 * Math.PI * r
  const offset = circ - (Math.max(5, Math.min(100, percent)) / 100) * circ
  return (
    <button className="progress-ring-btn" onClick={onCancel} title="点击取消">
      <svg width="26" height="26" viewBox="0 0 26 26">
        <circle cx="13" cy="13" r={r} fill="none" stroke="#E5E5EA" strokeWidth="2.4" />
        <circle
          cx="13"
          cy="13"
          r={r}
          fill="none"
          stroke="#007AFF"
          strokeWidth="2.4"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 13 13)"
        />
        <rect x="10" y="10" width="6" height="6" rx="1" fill="#007AFF" />
      </svg>
    </button>
  )
}

function AppStoreShell() {
  const [nav, setNav] = useState<NavTab>('discover')
  const [heroSlide, setHeroSlide] = useState<0 | 1>(0)
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string | null>(null)
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null)
  const [detailScrolled, setDetailScrolled] = useState(false)
  const [search, setSearch] = useState('')
  const [installed, setInstalled] = useState<InstalledApp[]>([])
  const [nativeApps, setNativeApps] = useState<Record<string, NativeAppRecord>>({})
  const [externalDetected, setExternalDetected] = useState<Record<string, DetectedExternal>>({})
  const [catalog, setCatalog] = useState<CatalogApp[]>([])
  const [loadingCatalog, setLoadingCatalog] = useState(true)
  const [installProgress, setInstallProgress] = useState<Record<string, { percent: number; message: string }>>({})
  const [cloudUrl, setCloudUrl] = useState('http://127.0.0.1:4100')
  const [profileId, setProfileId] = useState('guest')
  const [authToken, setAuthToken] = useState<string | null>(null)
  const [authUser, setAuthUser] = useState<{ id: string; email: string; name?: string } | null>(null)
  const [balance, setBalance] = useState<{ balance: number; available: number } | null>(null)
  const [storageStats, setStorageStats] = useState<{
    cas: { blobCount: number; totalBytes: number }
    toolchains: { runtimesBytes: number; venvsBytes: number; uvCacheBytes: number }
  } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [expandedUpdates, setExpandedUpdates] = useState<Record<string, boolean>>({})

  // Reviews
  const [reviews, setReviews] = useState<ReviewItem[]>([])
  const [showReviewForm, setShowReviewForm] = useState(false)
  const [revRating, setRevRating] = useState(5)
  const [revTitle, setRevTitle] = useState('')
  const [revBody, setRevBody] = useState('')

  // Account & Developer forms
  const [email, setEmail] = useState('dev@okaybase.ai')
  const [password, setPassword] = useState('password123')
  const [sideloadDir, setSideloadDir] = useState('')

  // Submit External App Sheet
  const [showSubmit, setShowSubmit] = useState(false)
  const [subName, setSubName] = useState('')
  const [subId, setSubId] = useState('')
  const [subCat, setSubCat] = useState<'agents' | 'develop' | 'create' | 'utilities'>('agents')
  const [subTagline, setSubTagline] = useState('')
  const [subDesc, setSubDesc] = useState('')
  const [subHome, setSubHome] = useState('https://')
  const [subMacUrl, setSubMacUrl] = useState('https://')
  const [subMacKind, setSubMacKind] = useState<'dmg' | 'zip' | 'cli' | 'webpage'>('webpage')
  const [subWinUrl, setSubWinUrl] = useState('https://')
  const [subAuthor, setSubAuthor] = useState('')

  const installedMap = useMemo(() => {
    const map = new Map<string, InstalledApp>()
    for (const app of installed) map.set(app.appId, app)
    return map
  }, [installed])

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 3200)
  }

  const refreshAll = async () => {
    const [cfg, appsList, nativeMap, stats, bal] = await Promise.all([
      window.okayHostShell.getConfig(),
      window.okayHostShell.call('packages.listInstalled') as Promise<InstalledApp[]>,
      window.okayHostShell.getNativeApps(),
      window.okayHostShell.call('cas.stats') as Promise<typeof storageStats>,
      window.okayHostShell.getBalance(),
    ])
    setCloudUrl(cfg.cloudUrl)
    setProfileId(cfg.profileId ?? 'guest')
    setAuthUser(cfg.user ?? null)
    setInstalled(appsList)
    setNativeApps(nativeMap)
    setStorageStats(stats)
    setBalance(bal)

    try {
      const catRes = await fetch(`${cfg.cloudUrl}/api/registry/catalog`)
      if (catRes.ok) {
        const j = (await catRes.json()) as { apps: CatalogApp[] }
        setCatalog(j.apps)
        const extItems = j.apps
          .filter((a) => a.listingType === 'external')
          .map((a) => ({ appId: a.appId, macos: a.platforms?.macos }))
        const detected = await window.okayHostShell.detectExternalApps(extItems)
        setExternalDetected(detected)
      }
    } catch {
      // Offline mode continues smoothly
    } finally {
      setLoadingCatalog(false)
    }
  }

  useEffect(() => {
    const unsubProgress = window.okayHostShell.onInstallProgress((ev) => {
      setInstallProgress((prev) => ({
        ...prev,
        [ev.appId]: { percent: ev.percent, message: ev.message },
      }))
    })
    const unsubLink = window.okayHostShell.onDeepLink(({ appId }) => {
      setSelectedAppId(appId)
    })

    void (async () => {
      const cfg = await window.okayHostShell.getConfig()
      setCloudUrl(cfg.cloudUrl)
      void fetch(`${cfg.cloudUrl}/api/registry/catalog`)
        .then((r) => (r.ok ? r.json() : null))
        .then(async (j: { apps: CatalogApp[] } | null) => {
          if (j?.apps) {
            setCatalog(j.apps)
            setLoadingCatalog(false)
            const extItems = j.apps
              .filter((a) => a.listingType === 'external')
              .map((a) => ({ appId: a.appId, macos: a.platforms?.macos }))
            const detected = await window.okayHostShell.detectExternalApps(extItems).catch(() => ({}))
            setExternalDetected(detected)
          }
        })
        .catch(() => setLoadingCatalog(false))

      if (!cfg.user) {
        try {
          const resp = await fetch(`${cfg.cloudUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              email: 'dev@okaybase.ai',
              password: 'password123',
              deviceId: 'desktop-host',
            }),
          })
          if (resp.ok) {
            const json = (await resp.json()) as {
              accessToken: string
              user: { id: string; email: string; name?: string }
            }
            setAuthToken(json.accessToken)
            const sessRes = await window.okayHostShell.setAuthSession({
              token: json.accessToken,
              user: json.user,
            })
            if (sessRes?.profileId) setProfileId(sessRes.profileId)
            setAuthUser(json.user)
          }
        } catch {
          // Offline mode continues cleanly
        }
      } else {
        setAuthUser(cfg.user)
        setProfileId(cfg.profileId ?? 'guest')
      }
      await refreshAll()
    })()

    return () => {
      unsubProgress()
      unsubLink()
    }
  }, [])

  useEffect(() => {
    if (!selectedAppId) {
      setReviews([])
      setShowReviewForm(false)
      return
    }
    void fetch(`${cloudUrl}/api/registry/apps/${encodeURIComponent(selectedAppId)}/reviews`)
      .then((r) => (r.ok ? r.json() : { reviews: [] }))
      .then((d: { reviews: ReviewItem[] }) => setReviews(d.reviews))
      .catch(() => setReviews([]))
  }, [selectedAppId, cloudUrl])

  const mergedApps = useMemo(() => {
    const byId = new Map<string, CatalogApp>()
    for (const c of catalog) byId.set(c.appId, c)
    for (const inst of installed) {
      if (!byId.has(inst.appId)) {
        byId.set(inst.appId, {
          appId: inst.appId,
          name: inst.manifest.name,
          description: inst.manifest.description,
          listingType: 'okaybase',
          tagline: inst.manifest.tagline,
          category: inst.manifest.category,
          accentColor: inst.manifest.accentColor,
          features: inst.manifest.features,
          author: inst.manifest.author,
          homepageUrl: inst.manifest.homepageUrl,
          releaseNotes: inst.manifest.releaseNotes,
          screenshots: inst.manifest.screenshots ?? [],
          latestVersion: inst.currentVersion,
          trust: inst.trust,
          permissions: inst.manifest.permissions,
          runtimes: inst.manifest.runtimes,
        })
      }
    }
    return Array.from(byId.values())
  }, [catalog, installed])

  const isAppInstalledLocally = (app: CatalogApp): boolean => {
    if (app.listingType === 'external') {
      return Boolean(externalDetected[app.appId]?.installed)
    }
    return installedMap.has(app.appId)
  }

  const updatableApps = useMemo(() => {
    return mergedApps.filter((a) => {
      if (a.listingType !== 'okaybase') return false
      const inst = installedMap.get(a.appId)
      return Boolean(inst && inst.currentVersion !== a.latestVersion)
    })
  }, [mergedApps, installedMap])

  const installedAppsList = useMemo(
    () => mergedApps.filter((a) => isAppInstalledLocally(a)),
    [mergedApps, installedMap, externalDetected],
  )

  const installOrUpdateApp = async (app: CatalogApp, e?: React.MouseEvent) => {
    e?.stopPropagation()
    setInstallProgress((p) => ({
      ...p,
      [app.appId]: { percent: 18, message: '准备下载安装…' },
    }))
    try {
      if (app.listingType === 'external') {
        const res = await window.okayHostShell.installExternalApp({
          appId: app.appId,
          name: app.name,
          version: app.latestVersion,
          macos: app.platforms?.macos,
        })
        await fetch(`${cloudUrl}/api/registry/apps/${encodeURIComponent(app.appId)}/download-hit`, {
          method: 'POST',
        }).catch(() => {})
        if (res.mode === 'opened-browser') {
          showToast(`已在浏览器打开 ${app.name} 官方下载页`)
        } else if (res.mode === 'cli-installed') {
          showToast(`已安装 ${app.name} 命令行工具`)
        } else {
          showToast(`已安装到 /Applications：${app.name}`)
        }
      } else {
        const res = await window.okayHostShell.installApp(app.appId)
        await fetch(`${cloudUrl}/api/registry/apps/${encodeURIComponent(app.appId)}/download-hit`, {
          method: 'POST',
        }).catch(() => {})
        showToast(res.bundlePath ? `已安装到 ${res.bundlePath}` : `已安装 ${app.name}`)
      }
      await refreshAll()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      showToast(/abort/i.test(msg) ? `已取消下载 ${app.name}` : `安装失败：${msg}`)
    } finally {
      setInstallProgress((p) => {
        const copy = { ...p }
        delete copy[app.appId]
        return copy
      })
    }
  }

  const launchApp = async (app: CatalogApp, e?: React.MouseEvent) => {
    e?.stopPropagation()
    try {
      if (app.listingType === 'external') {
        const det = externalDetected[app.appId]
        if (det?.installed) {
          await window.okayHostShell.launchExternalApp(det)
          return
        }
      }
      await window.okayHostShell.launchApp(app.appId)
    } catch (err) {
      showToast(`无法打开 ${app.name}：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const getPillSubNote = (app: CatalogApp): string => {
    if (isAppInstalledLocally(app)) return ''
    if (app.listingType === 'okaybase') return '原生跨端架构'
    if (app.platforms?.macos?.kind === 'webpage' || app.platforms?.macos?.kind === 'pkg') {
      return '官方外部源'
    }
    return app.platforms?.macos?.sizeLabel ?? '官方安装包'
  }

  const renderStoreButton = (item: CatalogApp, variant: 'subtle' | 'solid' = 'subtle') => {
    const activeProg = installProgress[item.appId]
    if (activeProg) {
      return (
        <ProgressRing
          percent={activeProg.percent}
          onCancel={(e) => {
            e.stopPropagation()
            void window.okayHostShell.cancelInstall(item.appId)
            setInstallProgress((p) => {
              const copy = { ...p }
              delete copy[item.appId]
              return copy
            })
          }}
        />
      )
    }

    if (item.listingType === 'external') {
      const det = externalDetected[item.appId]
      if (det?.installed) {
        return (
          <button className={`store-pill ${variant}`} onClick={(e) => void launchApp(item, e)}>
            打开
          </button>
        )
      }
      return (
        <button
          className={`store-pill ${variant}`}
          data-testid={`btn-get-${item.appId}`}
          onClick={(e) => void installOrUpdateApp(item, e)}
        >
          获取
        </button>
      )
    }

    const inst = installedMap.get(item.appId)
    if (!inst) {
      return (
        <button
          className={`store-pill ${variant}`}
          data-testid={`btn-get-${item.appId}`}
          onClick={(e) => void installOrUpdateApp(item, e)}
        >
          获取
        </button>
      )
    }
    if (inst.currentVersion !== item.latestVersion) {
      return (
        <button className={`store-pill ${variant}`} onClick={(e) => void installOrUpdateApp(item, e)}>
          更新
        </button>
      )
    }
    return (
      <button
        className={`store-pill ${variant}`}
        data-testid={`btn-open-${item.appId}`}
        onClick={(e) => void launchApp(item, e)}
      >
        打开
      </button>
    )
  }

  const renderStyleACard = (app: CatalogApp) => (
    <div
      key={app.appId}
      className="style-a-row"
      data-testid={`app-card-${app.appId}`}
      onClick={() => setSelectedAppId(app.appId)}
    >
      <AppIcon appId={app.appId} name={app.name} accentColor={app.accentColor} size={84} />
      <div className="style-a-body">
        <div>
          <div className="style-a-title">{app.name}</div>
          <div className="style-a-sub">{app.tagline || app.description}</div>
        </div>
        <div className="style-a-actions">
          {renderStoreButton(app, 'subtle')}
          {getPillSubNote(app) && <span className="action-note">{getPillSubNote(app)}</span>}
        </div>
      </div>
    </div>
  )

  const renderStyleBCard = (app: CatalogApp) => (
    <div
      key={app.appId}
      className="style-b-row"
      data-testid={`app-row-${app.appId}`}
      onClick={() => setSelectedAppId(app.appId)}
    >
      <AppIcon appId={app.appId} name={app.name} accentColor={app.accentColor} size={62} />
      <div className="style-b-body">
        <div className="style-b-title">{app.name}</div>
        <div className="style-b-sub">{app.tagline || app.description}</div>
      </div>
      <div className="pill-col-right">
        {renderStoreButton(app, 'subtle')}
        {getPillSubNote(app) && <span className="action-note">{getPillSubNote(app)}</span>}
      </div>
    </div>
  )

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return []
    return mergedApps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.appId.toLowerCase().includes(q) ||
        (a.author ?? '').toLowerCase().includes(q) ||
        (a.tagline ?? '').toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q),
    )
  }, [mergedApps, search])

  const detailApp = useMemo(
    () => (selectedAppId ? mergedApps.find((a) => a.appId === selectedAppId) ?? null : null),
    [selectedAppId, mergedApps],
  )

  const topChartApps = useMemo(
    () => [...mergedApps].sort((a, b) => (b.downloadsCount ?? 0) - (a.downloadsCount ?? 0)).slice(0, 9),
    [mergedApps],
  )

  const mediaApp = mergedApps.find((a) => a.appId === 'media-ai-studio')
  const pyApp = mergedApps.find((a) => a.appId === 'py-agent-studio')
  const claudeApp = mergedApps.find((a) => a.appId === 'claude-desktop')

  const categoryApps = useMemo(() => {
    if (nav === 'create') return mergedApps.filter((a) => a.category === 'create')
    if (nav === 'work') return mergedApps.filter((a) => a.category === 'utilities')
    if (nav === 'agents') return mergedApps.filter((a) => a.category === 'agents')
    if (nav === 'develop') return mergedApps.filter((a) => a.category === 'develop' || a.appId === 'py-agent-studio')
    if (nav === 'categories' && selectedCategoryFilter) {
      if (selectedCategoryFilter === 'all-native') return mergedApps.filter((a) => a.listingType === 'okaybase')
      return mergedApps.filter((a) => a.category === selectedCategoryFilter)
    }
    return mergedApps.slice(0, 8)
  }, [mergedApps, nav, selectedCategoryFilter])

  const submitReview = async () => {
    if (!detailApp || !revTitle.trim() || !revBody.trim()) return
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (authToken) headers.authorization = `Bearer ${authToken}`
    const resp = await fetch(`${cloudUrl}/api/registry/apps/${encodeURIComponent(detailApp.appId)}/reviews`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ rating: revRating, title: revTitle.trim(), body: revBody.trim() }),
    })
    if (!resp.ok) {
      showToast('请先在左下角账号页面登录后评价')
      return
    }
    setRevTitle('')
    setRevBody('')
    setShowReviewForm(false)
    showToast('感谢您的评价')
    const r = await fetch(`${cloudUrl}/api/registry/apps/${encodeURIComponent(detailApp.appId)}/reviews`)
    if (r.ok) {
      const j = (await r.json()) as { reviews: ReviewItem[] }
      setReviews(j.reviews)
    }
    await refreshAll()
  }

  const submitExternalListing = async () => {
    if (!subName.trim() || !subId.trim() || !subTagline.trim()) return
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (authToken) headers.authorization = `Bearer ${authToken}`
    const resp = await fetch(`${cloudUrl}/api/registry/external`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        appId: subId.trim().toLowerCase(),
        name: subName.trim(),
        version: '1.0.0',
        tagline: subTagline.trim(),
        description: subDesc.trim() || subTagline.trim(),
        category: subCat,
        author: subAuthor.trim() || 'Community',
        homepageUrl: subHome.trim(),
        platforms: {
          ...(subMacUrl.trim().length > 8 ? { macos: { kind: subMacKind, url: subMacUrl.trim() } } : {}),
          ...(subWinUrl.trim().length > 8 ? { windows: { kind: 'webpage', url: subWinUrl.trim() } } : {}),
        },
      }),
    })
    if (!resp.ok) {
      showToast(`提交失败：${await resp.text()}`)
      return
    }
    setShowSubmit(false)
    showToast(`已成功上架「${subName.trim()}」`)
    await refreshAll()
    setSelectedAppId(subId.trim().toLowerCase())
  }

  const signIn = async () => {
    const resp = await fetch(`${cloudUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, deviceId: 'desktop-host' }),
    })
    if (!resp.ok) {
      showToast('账号或密码不正确')
      return
    }
    const json = (await resp.json()) as {
      accessToken: string
      user: { id: string; email: string; name?: string }
    }
    setAuthToken(json.accessToken)
    const sessRes = await window.okayHostShell.setAuthSession({
      token: json.accessToken,
      user: json.user,
    })
    if (sessRes?.profileId) setProfileId(sessRes.profileId)
    setAuthUser(json.user)
    showToast(`已登录 ${json.user.email}`)
    await refreshAll()
  }

  return (
    <div className="appstore-layout">
      <aside className="sidebar">
        <div className="sidebar-traffic-drag" />

        <div className="search-wrap">
          <span className="search-glyph">
            <SearchIcon size={13} />
          </span>
          <input
            className="search-field"
            placeholder="搜索"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setSelectedAppId(null)
            }}
          />
          {search && (
            <button className="search-clear" onClick={() => setSearch('')} aria-label="清除">
              <XCircleIcon size={14} />
            </button>
          )}
        </div>

        <nav className="nav-list">
          {(
            [
              ['discover', '探索', <StarIcon key="1" size={16} />],
              ['create', '创作', <PaintbrushIcon key="2" size={16} />],
              ['work', '工作', <PaperplaneIcon key="3" size={16} />],
              ['agents', 'AI 智能', <RocketIcon key="4" size={16} />],
              ['develop', '开发', <HammerIcon key="5" size={16} />],
              ['categories', '类别', <CategoriesGridIcon key="6" size={16} />],
              ['updates', '更新', <UpdateTrayIcon key="7" size={16} />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              className={`nav-row ${nav === id && !selectedAppId && !search.trim() ? 'active' : ''}`}
              data-testid={`nav-${id}`}
              onClick={() => {
                setNav(id)
                setSelectedCategoryFilter(null)
                setSelectedAppId(null)
                setSearch('')
              }}
            >
              <span className="nav-row-left">
                <span className="nav-icon">{icon}</span>
                <span>{label}</span>
              </span>
              {id === 'updates' && updatableApps.length > 0 && (
                <span className="nav-badge-dot">{updatableApps.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <button
          className={`profile-btn ${nav === 'account' && !selectedAppId ? 'active' : ''}`}
          onClick={() => {
            setNav('account')
            setSelectedAppId(null)
            setSearch('')
          }}
        >
          <div className="profile-avatar">
            {(authUser?.name ?? authUser?.email ?? 'O').slice(0, 1).toUpperCase()}
          </div>
          <div className="profile-name">
            {authUser ? authUser.name || authUser.email.split('@')[0] : '登录账号'}
          </div>
        </button>
      </aside>

      <main
        className="main-canvas"
        onScroll={(e) => {
          const isScrolled = e.currentTarget.scrollTop > 130
          if (isScrolled !== detailScrolled) setDetailScrolled(isScrolled)
        }}
      >
        {detailApp ? (
          <div>
            <header className={`detail-glass-bar ${detailScrolled ? 'scrolled' : ''}`}>
              <button
                className="glass-circle-btn"
                onClick={() => {
                  setSelectedAppId(null)
                  setDetailScrolled(false)
                }}
                aria-label="返回"
              >
                <ChevronLeftIcon size={16} />
              </button>

              <div className="detail-glass-center">
                <AppIcon appId={detailApp.appId} name={detailApp.name} accentColor={detailApp.accentColor} size={24} />
                <span>{detailApp.name}</span>
              </div>

              <div className="detail-glass-right">
                <div className="detail-glass-actions-reveal">
                  <span className="action-note">
                    {detailApp.listingType === 'okaybase' ? '原生跨端架构' : '官方外部源'}
                  </span>
                  {renderStoreButton(detailApp, 'solid')}
                </div>
                <button
                  className="glass-circle-btn"
                  title="打开官方网站"
                  onClick={() =>
                    void window.okayHostShell.openExternalUrl(
                      detailApp.homepageUrl || 'http://127.0.0.1:4120',
                    )
                  }
                >
                  <ShareIcon size={15} />
                </button>
              </div>
            </header>

            <div className="detail-pad">
              <div className="detail-hero">
                <AppIcon
                  appId={detailApp.appId}
                  name={detailApp.name}
                  accentColor={detailApp.accentColor}
                  size={118}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h1 style={{ fontSize: 25, fontWeight: 700, margin: '0 0 4px' }}>{detailApp.name}</h1>
                  <p style={{ fontSize: 14.5, color: 'var(--text-secondary)', margin: '0 0 16px' }}>
                    {detailApp.tagline || detailApp.description}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    {renderStoreButton(detailApp, 'solid')}
                    {detailApp.listingType === 'okaybase' && nativeApps[detailApp.appId]?.bundlePath && (
                      <button
                        className="store-pill subtle"
                        onClick={() =>
                          void window.okayHostShell.revealPath(nativeApps[detailApp.appId]!.bundlePath)
                        }
                      >
                        在访达中显示 .app
                      </button>
                    )}
                    {isAppInstalledLocally(detailApp) && (
                      <button
                        className="store-pill danger"
                        onClick={async () => {
                          if (detailApp.listingType === 'external') {
                            const det = externalDetected[detailApp.appId]
                            if (det) {
                              const res = await window.okayHostShell.uninstallExternalApp(det)
                              showToast(res.removed ? `已卸载 ${detailApp.name}` : `已在访达定位 ${detailApp.name}`)
                            }
                          } else {
                            await window.okayHostShell.uninstallApp(detailApp.appId)
                            showToast(`已从本机卸载 ${detailApp.name}`)
                          }
                          await refreshAll()
                        }}
                      >
                        卸载
                      </button>
                    )}
                  </div>
                  {installProgress[detailApp.appId] && (
                    <div style={{ fontSize: 12, color: 'var(--apple-blue)', marginTop: 8 }}>
                      {installProgress[detailApp.appId]!.message}
                    </div>
                  )}
                  {detailApp.listingType === 'okaybase' && nativeApps[detailApp.appId]?.bundlePath && (
                    <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 8 }}>
                      已安装至系统目录：{nativeApps[detailApp.appId]!.bundlePath}
                    </div>
                  )}
                </div>
              </div>

              <div className="detail-specs">
                <div className="spec-col">
                  <div className="spec-label">评分</div>
                  <div className="spec-val">{detailApp.ratingAvg?.toFixed(1) ?? '4.9'} ★</div>
                  <div className="spec-sub">{detailApp.ratingCount ?? reviews.length} 个评分</div>
                </div>
                <div className="spec-col">
                  <div className="spec-label">类别</div>
                  <div className="spec-val">{CATEGORY_LABELS[detailApp.category ?? 'utilities'] ?? '实用工具'}</div>
                  <div className="spec-sub">{detailApp.author ?? 'OkayBase'}</div>
                </div>
                <div className="spec-col">
                  <div className="spec-label">版本</div>
                  <div className="spec-val">{detailApp.latestVersion}</div>
                  <div className="spec-sub">最新正式版</div>
                </div>
                <div className="spec-col">
                  <div className="spec-label">兼容平台</div>
                  <div className="spec-val">
                    {detailApp.listingType === 'okaybase'
                      ? 'Mac / Win / Web'
                      : [detailApp.platforms?.macos ? 'macOS' : '', detailApp.platforms?.windows ? 'Windows' : '']
                          .filter(Boolean)
                          .join(' · ') || 'macOS'}
                  </div>
                  <div className="spec-sub">{detailApp.platforms?.macos?.sizeLabel ?? '开箱即用'}</div>
                </div>
              </div>

              {(detailApp.screenshots?.length ?? 0) > 0 && (
                <div style={{ marginBottom: 28 }}>
                  <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 12px' }}>预览</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
                    {detailApp.screenshots!.map((src, idx) => {
                      const fullUrl = resolveAssetUrl(cloudUrl, src)
                      return (
                        <img
                          key={idx}
                          className="screenshot-thumb"
                          src={fullUrl}
                          alt={detailApp.name}
                          onClick={() => setLightboxUrl(fullUrl)}
                        />
                      )
                    })}
                  </div>
                </div>
              )}

              {detailApp.releaseNotes && (
                <div className="section-divider">
                  <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 10px' }}>新功能 ({detailApp.latestVersion})</h3>
                  <pre style={{ margin: 0, fontSize: 13.5, lineHeight: 1.7, color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
                    {detailApp.releaseNotes}
                  </pre>
                </div>
              )}

              <div className="section-divider">
                <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 10px' }}>简介</h3>
                <p style={{ fontSize: 14, lineHeight: 1.65, margin: '0 0 14px', maxWidth: 740 }}>
                  {detailApp.description}
                </p>
                {(detailApp.features ?? []).map((f, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 13.5, color: 'var(--text-secondary)' }}>
                    <CheckCircleIcon size={15} />
                    <span>{f}</span>
                  </div>
                ))}
              </div>

              <div className="section-divider" style={{ marginBottom: 12 }}>
                <div className="section-bar">
                  <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>评分及评论</h3>
                  <button className="store-pill subtle" onClick={() => setShowReviewForm((v) => !v)}>
                    {showReviewForm ? '收起' : '撰写评论'}
                  </button>
                </div>

                {showReviewForm && (
                  <div className="review-card" style={{ marginBottom: 14 }}>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 8, alignItems: 'center' }}>
                      <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>点击星级：</span>
                      {[1, 2, 3, 4, 5].map((s) => (
                        <button
                          key={s}
                          onClick={() => setRevRating(s)}
                          style={{ border: 'none', background: 'transparent', fontSize: 18, cursor: 'pointer', color: s <= revRating ? '#F59E0B' : '#D1D5DB', padding: 0 }}
                        >
                          ★
                        </button>
                      ))}
                    </div>
                    <input className="sheet-input" placeholder="评价标题" value={revTitle} onChange={(e) => setRevTitle(e.target.value)} />
                    <textarea className="sheet-textarea" placeholder="写下使用感受…" value={revBody} onChange={(e) => setRevBody(e.target.value)} />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button className="store-pill solid" onClick={() => void submitReview()}>发布评价</button>
                    </div>
                  </div>
                )}

                {reviews.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-tertiary)', margin: 0 }}>暂无评论，点击右上角发布首条评价。</p>
                ) : (
                  <div className="reviews-grid">
                    {reviews.map((rev) => (
                      <div key={rev.id} className="review-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                          <strong style={{ fontSize: 13.5 }}>{rev.title}</strong>
                          <span style={{ color: '#F59E0B', fontSize: 12 }}>{'★'.repeat(rev.rating)}</span>
                        </div>
                        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 8px', lineHeight: 1.5 }}>{rev.body}</p>
                        <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>{rev.authorName}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <section className="detail-tinted-band">
              <div className="section-bar">
                <h2 className="section-heading">你可能还喜欢</h2>
                <button className="section-link" onClick={() => setSelectedAppId(null)}>
                  查看全部
                </button>
              </div>
              <div className="style-a-grid">
                {mergedApps
                  .filter((a) => a.appId !== detailApp.appId)
                  .slice(0, 4)
                  .map(renderStyleACard)}
              </div>
            </section>
          </div>
        ) : (
          <div>
            <div className="drag-strip-top" />
            <div className="page-pad">
              {search.trim() ? (
                <div>
                  <h1 className="page-heading">搜索 “{search.trim()}”</h1>
                  {searchResults.length === 0 ? (
                    <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>未找到匹配的软件或 AI Agent。</p>
                  ) : (
                    <div className="style-a-grid">{searchResults.map(renderStyleACard)}</div>
                  )}
                </div>
              ) : nav === 'discover' ? (
                <div>
                  <h1 className="page-heading">探索</h1>

                  {loadingCatalog && mergedApps.length === 0 ? (
                    <p style={{ color: 'var(--text-tertiary)', fontSize: 14 }}>正在加载商店内容…</p>
                  ) : (
                    <>
                      <div className="hero-carousel-wrap">
                        <div
                          className="hero-stage"
                          onClick={() => {
                            const target = heroSlide === 0 ? mediaApp : claudeApp
                            if (target) setSelectedAppId(target.appId)
                          }}
                        >
                          <div className={`hero-left-panel ${heroSlide === 1 ? 'claude' : ''}`}>
                            <div>
                              <div className="hero-kicker">{heroSlide === 0 ? '编辑呈现' : 'AI AGENT 专题'}</div>
                              <h2 className="hero-headline">
                                {heroSlide === 0
                                  ? '2026 年 AI 应用与跨端精选榜单'
                                  : 'Claude 与主流 Agent 桌面齐聚'}
                              </h2>
                            </div>
                            <p className="hero-bottom-caption">
                              {heroSlide === 0
                                ? '为原生独立安装的桌面体验喝彩'
                                : '一键直装至 /Applications，即装即用'}
                            </p>
                          </div>
                          <HeroStageArtwork variant={heroSlide === 0 ? 'blue' : 'claude'} />
                        </div>
                        <div
                          className="hero-peek-sliver"
                          title="切换编辑精选"
                          onClick={() => setHeroSlide((s) => (s === 0 ? 1 : 0))}
                        />
                      </div>

                      <div className="award-row-wrap">
                        <div
                          className="award-card"
                          data-testid="award-media-ai-studio"
                          onClick={() => mediaApp && setSelectedAppId(mediaApp.appId)}
                        >
                          <div className="award-text">
                            <div className="award-kicker">APP STORE AWARDS</div>
                            <h3 className="award-title">年度原生 Mac App</h3>
                            <div className="award-sub">Media AI Studio</div>
                          </div>
                          <div className="award-medallion blue">
                            <AppIcon appId="media-ai-studio" name="Media AI Studio" size={66} />
                          </div>
                        </div>

                        <div
                          className="award-card"
                          data-testid="award-claude-desktop"
                          onClick={() => claudeApp && setSelectedAppId(claudeApp.appId)}
                        >
                          <div className="award-text">
                            <div className="award-kicker">编辑挚爱 AI AGENT</div>
                            <h3 className="award-title">高效协同每一步</h3>
                            <div className="award-sub">Claude 桌面端</div>
                          </div>
                          <div className="award-medallion warm">
                            <AppIcon appId="claude-desktop" name="Claude" size={66} />
                          </div>
                        </div>

                        <div
                          className="award-peek-sliver"
                          onClick={() => pyApp && setSelectedAppId(pyApp.appId)}
                        />
                      </div>

                      <div className="section-divider">
                        <div className="section-bar">
                          <h2 className="section-heading">本周热门榜</h2>
                          <button className="section-link" onClick={() => setNav('categories')}>
                            查看全部
                          </button>
                        </div>
                        <div className="chart-grid-3">
                          {topChartApps.map((app, idx) => (
                            <div
                              key={app.appId}
                              className="chart-row"
                              data-testid={`app-row-${app.appId}`}
                              onClick={() => setSelectedAppId(app.appId)}
                            >
                              <span className="rank-num">{idx + 1}</span>
                              <AppIcon appId={app.appId} name={app.name} accentColor={app.accentColor} size={46} />
                              <div className="style-b-body">
                                <div className="style-b-title">{app.name}</div>
                                <div className="style-b-sub">{app.tagline || app.description}</div>
                              </div>
                              {renderStoreButton(app, 'subtle')}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="section-divider">
                        <div className="section-bar">
                          <h2 className="section-heading">原生跨端与核心 Agent</h2>
                          <button className="section-link" onClick={() => setNav('agents')}>
                            查看全部
                          </button>
                        </div>
                        <div className="style-a-grid">
                          {[...mergedApps.filter((a) => a.listingType === 'okaybase'), ...mergedApps.filter((a) => a.listingType === 'external').slice(0, 4)].map(
                            renderStyleACard,
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : nav === 'categories' ? (
                <div>
                  <h1 className="page-heading">类别</h1>
                  <div className="cat-dir-grid">
                    {CATEGORY_DIRECTORY.map((c) => (
                      <button
                        key={c.id}
                        className="cat-dir-row"
                        onClick={() => setSelectedCategoryFilter(c.filterCat)}
                      >
                        <CategorySymbol kind={c.symbol} />
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="section-divider">
                    <div className="section-bar">
                      <h2 className="section-heading">
                        {selectedCategoryFilter ? '筛选结果' : '编辑精选'}
                      </h2>
                      {selectedCategoryFilter ? (
                        <button className="section-link" onClick={() => setSelectedCategoryFilter(null)}>
                          清除筛选
                        </button>
                      ) : (
                        <button className="section-link" onClick={() => setNav('agents')}>
                          查看全部
                        </button>
                      )}
                    </div>
                    <div className="style-b-grid">{categoryApps.map(renderStyleBCard)}</div>
                  </div>
                </div>
              ) : nav === 'updates' ? (
                <div>
                  <h1 className="page-heading">更新</h1>

                  {updatableApps.length > 0 && (
                    <div style={{ marginBottom: 28 }}>
                      <div className="section-bar">
                        <h2 className="section-heading">可用更新 ({updatableApps.length})</h2>
                      </div>
                      <div className="updates-grid">
                        {updatableApps.map((app) => (
                          <div key={app.appId} className="update-item">
                            <div className="update-top" onClick={() => setSelectedAppId(app.appId)}>
                              <AppIcon appId={app.appId} name={app.name} accentColor={app.accentColor} size={54} />
                              <div className="update-meta">
                                <div className="update-name">{app.name}</div>
                                <div className="update-date">新版本 {app.latestVersion}</div>
                              </div>
                              {renderStoreButton(app, 'subtle')}
                            </div>
                            <div className="update-notes">{app.releaseNotes || app.tagline}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="section-bar">
                    <h2 className="section-heading">最近更新</h2>
                  </div>

                  {installedAppsList.length === 0 ? (
                    <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
                      本机暂未安装应用，前往「探索」页即可一键装入 /Applications。
                    </p>
                  ) : (
                    <div className="updates-grid">
                      {installedAppsList.map((app) => {
                        const notes =
                          app.releaseNotes ||
                          `• 已安装版本 ${app.latestVersion}，运行在系统 /Applications`
                        const isExpanded = Boolean(expandedUpdates[app.appId])
                        return (
                          <div key={app.appId} className="update-item">
                            <div className="update-top" onClick={() => setSelectedAppId(app.appId)}>
                              <AppIcon appId={app.appId} name={app.name} accentColor={app.accentColor} size={54} />
                              <div className="update-meta">
                                <div className="update-name">{app.name}</div>
                                <div className="update-date">
                                  版本 {app.latestVersion} ·{' '}
                                  {app.listingType === 'okaybase' ? 'OkayBase 原生' : '本机已安装'}
                                </div>
                              </div>
                              {renderStoreButton(app, 'subtle')}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
                              <div className="update-notes">
                                {isExpanded ? notes : notes.split('\n').slice(0, 2).join('\n')}
                              </div>
                              {notes.split('\n').length > 2 && !isExpanded && (
                                <button
                                  className="section-link"
                                  style={{ flexShrink: 0 }}
                                  onClick={() => setExpandedUpdates((prev) => ({ ...prev, [app.appId]: true }))}
                                >
                                  更多
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : nav === 'account' ? (
                <div>
                  <h1 className="page-heading">账号与本机管理</h1>
                  <div className="account-card-box">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                      <div>
                        <div style={{ fontSize: 17, fontWeight: 700 }}>
                          {authUser ? authUser.name || authUser.email : '未登录'}
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3 }}>
                          {authUser
                            ? `${authUser.email} · ${balance ? `${balance.available} 积分可用` : '云端已连接'}`
                            : '登录账号以发表评价、提交软件并同步数据'}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 4 }}>
                          本地隔离空间：{profileId}（切号自动隔离本地库、密钥与沙盒分区）
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        {authUser && (
                          <button
                            className="store-pill subtle"
                            onClick={async () => {
                              const res = await window.okayHostShell.signOut()
                              setAuthToken(null)
                              setAuthUser(null)
                              setBalance(null)
                              setProfileId(res.profileId)
                              showToast('已退出登录并切换回独立访客空间')
                              await refreshAll()
                            }}
                          >
                            退出登录
                          </button>
                        )}
                        <button className="store-pill solid" onClick={() => setShowSubmit(true)}>
                          提交或上架应用
                        </button>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
                    <div className="account-card-box" style={{ marginBottom: 0 }}>
                      <strong style={{ fontSize: 14 }}>切换商店账号</strong>
                      <div style={{ marginTop: 10 }}>
                        <input className="sheet-input" value={email} onChange={(e) => setEmail(e.target.value)} />
                        <input className="sheet-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
                        <button className="store-pill solid" onClick={() => void signIn()}>登录</button>
                      </div>
                    </div>

                    <div className="account-card-box" style={{ marginBottom: 0 }}>
                      <strong style={{ fontSize: 14 }}>本地缓存与开发者包 (.okpkg)</strong>
                      <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '6px 0 10px' }}>
                        缓存占用：{storageStats ? formatBytes(storageStats.cas.totalBytes + storageStats.toolchains.venvsBytes) : '—'}
                      </p>
                      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                        <button
                          className="store-pill subtle"
                          onClick={async () => {
                            const res = (await window.okayHostShell.call('cas.gc')) as { freedBytes: number }
                            showToast(`已清理缓存 ${formatBytes(res.freedBytes)}`)
                            await refreshAll()
                          }}
                        >
                          清理缓存
                        </button>
                        <button
                          className="store-pill subtle"
                          onClick={async () => {
                            const res = await window.okayHostShell.installStoreToApplications()
                            showToast(`已更新至 ${res.bundlePath}`)
                          }}
                        >
                          更新商店本体
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          className="sheet-input"
                          style={{ marginBottom: 0 }}
                          placeholder="本地 dist-okpkg 目录"
                          value={sideloadDir}
                          onChange={(e) => setSideloadDir(e.target.value)}
                        />
                        <button
                          className="store-pill subtle"
                          onClick={async () => {
                            const dir = await window.okayHostShell.pickDirectory()
                            if (dir) setSideloadDir(dir)
                          }}
                        >
                          浏览
                        </button>
                        <button
                          className="store-pill solid"
                          disabled={!sideloadDir.trim()}
                          onClick={async () => {
                            const res = (await window.okayHostShell.call('packages.installFromLocalDir', {
                              pkgDir: sideloadDir.trim(),
                            })) as { appId: string }
                            showToast(`已导入 ${res.appId}`)
                            await refreshAll()
                          }}
                        >
                          导入
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* 创作 / 工作 / AI 智能 / 开发 — 1:1 replica of apple-develop.png */
                <div>
                  <h1 className="page-heading">
                    {nav === 'create'
                      ? '创作'
                      : nav === 'work'
                        ? '工作'
                        : nav === 'agents'
                          ? 'AI 智能'
                          : '开发'}
                  </h1>

                  <div className="cat-stories-wrap">
                    <div
                      className="cat-story-item"
                      onClick={() => {
                        const target =
                          nav === 'create'
                            ? mediaApp
                            : nav === 'agents'
                              ? claudeApp
                              : pyApp ?? mergedApps[0]
                        if (target) setSelectedAppId(target.appId)
                      }}
                    >
                      <div className="cat-story-kicker">入门</div>
                      <div className="cat-story-title">
                        {nav === 'create'
                          ? 'Media AI Studio 音视频工坊'
                          : nav === 'agents'
                            ? 'Claude 与 MCP 本地工作流'
                            : 'PyAgent Studio 为效率提速'}
                      </div>
                      <div className="cat-story-sub">
                        {nav === 'create'
                          ? '裁剪与格式转换一站搞定'
                          : nav === 'agents'
                            ? '连接本地文件夹与终端能力'
                            : '开箱即用的桌面脚本运行台'}
                      </div>
                      <div className="story-wide-frame">
                        <CategoryBannerGraphic
                          kind={nav === 'create' ? 'studio' : nav === 'agents' ? 'agents' : 'code'}
                        />
                      </div>
                    </div>

                    <div
                      className="cat-story-item"
                      onClick={() => {
                        const cursor = mergedApps.find((a) => a.appId === 'cursor')
                        const target =
                          nav === 'create'
                            ? mergedApps.find((a) => a.appId === 'figma')
                            : cursor ?? mergedApps[0]
                        if (target) setSelectedAppId(target.appId)
                      }}
                    >
                      <div className="cat-story-kicker">聚焦开发者</div>
                      <div className="cat-story-title">
                        {nav === 'create'
                          ? '桌面端界面设计协同'
                          : '新一代 AI Agent 协同编程'}
                      </div>
                      <div className="cat-story-sub">
                        {nav === 'create'
                          ? '支持 Figma / OBS / CapCut 一站直达'
                          : 'Cursor · Claude Code · OpenAI Codex'}
                      </div>
                      <div className="story-wide-frame">
                        <CategoryBannerGraphic kind={nav === 'develop' ? 'agents' : 'studio'} />
                      </div>
                    </div>

                    <div className="cat-story-peek">
                      <div className="cat-story-peek-box" />
                    </div>
                  </div>

                  <div className="section-divider">
                    <div className="section-bar">
                      <h2 className="section-heading">
                        {nav === 'develop'
                          ? '开发者必备'
                          : nav === 'agents'
                            ? '主流 AI Agent 必备'
                            : nav === 'create'
                              ? '创作与设计必备'
                              : '高效办公必备'}
                      </h2>
                      <button className="section-link" onClick={() => setNav('categories')}>
                        查看全部
                      </button>
                    </div>
                    <div className="style-a-grid">{categoryApps.map(renderStyleACard)}</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {lightboxUrl && (
        <div className="lightbox-backdrop" onClick={() => setLightboxUrl(null)}>
          <img className="lightbox-img" src={lightboxUrl} alt="预览" />
        </div>
      )}

      {toast && <div className="toast-float">{toast}</div>}

      {showSubmit && (
        <div className="sheet-backdrop" onClick={() => setShowSubmit(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>提交软件至商店市场</h3>
              <button style={{ border: 'none', background: 'transparent', cursor: 'pointer' }} onClick={() => setShowSubmit(false)}>
                <XCircleIcon size={18} />
              </button>
            </div>
            <label className="sheet-label">应用名称</label>
            <input className="sheet-input" value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="如：Continue" />
            <label className="sheet-label">唯一标识 (appId)</label>
            <input className="sheet-input" value={subId} onChange={(e) => setSubId(e.target.value)} placeholder="小写字母与短横线，如 continue" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label className="sheet-label">分类</label>
                <select className="sheet-input" value={subCat} onChange={(e) => setSubCat(e.target.value as typeof subCat)}>
                  <option value="agents">AI Agent</option>
                  <option value="develop">开发</option>
                  <option value="create">创作</option>
                  <option value="utilities">效率</option>
                </select>
              </div>
              <div>
                <label className="sheet-label">开发商</label>
                <input className="sheet-input" value={subAuthor} onChange={(e) => setSubAuthor(e.target.value)} />
              </div>
            </div>
            <label className="sheet-label">一句话简介</label>
            <input className="sheet-input" value={subTagline} onChange={(e) => setSubTagline(e.target.value)} />
            <label className="sheet-label">官网链接</label>
            <input className="sheet-input" value={subHome} onChange={(e) => setSubHome(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 10 }}>
              <div>
                <label className="sheet-label">macOS 类型</label>
                <select className="sheet-input" value={subMacKind} onChange={(e) => setSubMacKind(e.target.value as typeof subMacKind)}>
                  <option value="webpage">官网跳转</option>
                  <option value="zip">直链 .zip</option>
                  <option value="dmg">直链 .dmg</option>
                  <option value="cli">CLI 命令</option>
                </select>
              </div>
              <div>
                <label className="sheet-label">macOS 下载 / 官网地址</label>
                <input className="sheet-input" value={subMacUrl} onChange={(e) => setSubMacUrl(e.target.value)} />
              </div>
            </div>
            <label className="sheet-label">Windows 下载地址</label>
            <input className="sheet-input" value={subWinUrl} onChange={(e) => setSubWinUrl(e.target.value)} />
            <label className="sheet-label">详细介绍</label>
            <textarea className="sheet-textarea" value={subDesc} onChange={(e) => setSubDesc(e.target.value)} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="store-pill subtle" onClick={() => setShowSubmit(false)}>取消</button>
              <button className="store-pill solid" onClick={() => void submitExternalListing()}>提交上架</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<AppStoreShell />)
