import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AppIcon, StoryArtwork } from './AppIcons.js'
import {
  ArrowUpRightIcon,
  BoltIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  DownloadCircleIcon,
  HammerIcon,
  InstalledIcon,
  PaintbrushIcon,
  PlusSquareIcon,
  RefreshIcon,
  SearchIcon,
  SparklesIcon,
  StarIcon,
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
  getConfig: () => Promise<{ rootDir: string; cloudUrl: string; user?: { id: string; email: string } }>
  getBalance: () => Promise<{ balance: number; reserved: number; available: number } | null>
  setAuthSession: (data: { token: string; user: { id: string; email: string; name?: string } }) => Promise<void>
}

declare global {
  interface Window {
    okayHostShell: ShellBridge
  }
}

type NavTab = 'discover' | 'agents' | 'create' | 'develop' | 'utilities' | 'updates' | 'installed'

const CATEGORY_LABELS: Record<string, string> = {
  agents: 'AI Agent',
  create: '创作与媒体',
  develop: '开发与效率',
  utilities: '实用工具',
}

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
  const [sourceFilter, setSourceFilter] = useState<'all' | 'okaybase' | 'external'>('all')
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [installed, setInstalled] = useState<InstalledApp[]>([])
  const [nativeApps, setNativeApps] = useState<Record<string, NativeAppRecord>>({})
  const [externalDetected, setExternalDetected] = useState<Record<string, DetectedExternal>>({})
  const [catalog, setCatalog] = useState<CatalogApp[]>([])
  const [loadingCatalog, setLoadingCatalog] = useState(true)
  const [installProgress, setInstallProgress] = useState<Record<string, { percent: number; message: string }>>({})
  const [cloudUrl, setCloudUrl] = useState('http://127.0.0.1:4100')
  const [authToken, setAuthToken] = useState<string | null>(null)
  const [authUser, setAuthUser] = useState<{ id: string; email: string; name?: string } | null>(null)
  const [balance, setBalance] = useState<{ balance: number; available: number } | null>(null)
  const [storageStats, setStorageStats] = useState<{
    cas: { blobCount: number; totalBytes: number }
    toolchains: { runtimesBytes: number; venvsBytes: number; uvCacheBytes: number }
  } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)

  // Reviews for detail view
  const [reviews, setReviews] = useState<ReviewItem[]>([])
  const [showReviewForm, setShowReviewForm] = useState(false)
  const [revRating, setRevRating] = useState(5)
  const [revTitle, setRevTitle] = useState('')
  const [revBody, setRevBody] = useState('')

  // Account & Settings modal
  const [showSettings, setShowSettings] = useState(false)
  const [settingsTab, setSettingsTab] = useState<'account' | 'system'>('account')
  const [email, setEmail] = useState('dev@okaybase.ai')
  const [password, setPassword] = useState('password123')
  const [sideloadDir, setSideloadDir] = useState('')

  // Submit App modal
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
    }, 3400)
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
    if (cfg.user) setAuthUser(cfg.user)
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
      // Offline mode keeps installed apps working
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
      // Load catalog immediately in parallel so UI renders instantaneously
      void fetch(`${cfg.cloudUrl}/api/registry/catalog`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { apps: CatalogApp[] } | null) => {
          if (j?.apps) {
            setCatalog(j.apps)
            setLoadingCatalog(false)
          }
        })
        .catch(() => {})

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
          await window.okayHostShell.setAuthSession({ token: json.accessToken, user: json.user })
          setAuthUser(json.user)
        }
      } catch {
        // Offline mode continues cleanly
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

  const installedCount = useMemo(
    () => mergedApps.filter((a) => isAppInstalledLocally(a)).length,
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
          showToast(`已安装到「应用程序」：${app.name}`)
        }
      } else {
        const res = await window.okayHostShell.installApp(app.appId)
        await fetch(`${cloudUrl}/api/registry/apps/${encodeURIComponent(app.appId)}/download-hit`, {
          method: 'POST',
        }).catch(() => {})
        showToast(res.bundlePath ? `已安装到「应用程序」：${app.name}.app` : `已安装 ${app.name}`)
      }
      await refreshAll()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (!/abort/i.test(msg)) {
        showToast(`安装 ${app.name} 失败：${msg}`)
      } else {
        showToast(`已取消下载 ${app.name}`)
      }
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

  const renderStoreButton = (
    item: CatalogApp,
    variant: 'subtle' | 'solid' | 'translucent' = 'subtle',
  ) => {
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
          <button
            className={`store-pill ${variant}`}
            onClick={(e) => void launchApp(item, e)}
          >
            打开
          </button>
        )
      }
      const macKind = item.platforms?.macos?.kind
      const label = macKind === 'webpage' || macKind === 'pkg' ? '官网获取' : '获取'
      return (
        <button
          className={`store-pill ${variant}`}
          data-testid={`btn-get-${item.appId}`}
          onClick={(e) => void installOrUpdateApp(item, e)}
        >
          {label}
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
        <button
          className={`store-pill ${variant}`}
          onClick={(e) => void installOrUpdateApp(item, e)}
        >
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

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase()
    return mergedApps.filter((a) => {
      if (sourceFilter !== 'all' && a.listingType !== sourceFilter) return false
      if (nav === 'agents' && a.category !== 'agents') return false
      if (nav === 'create' && a.category !== 'create') return false
      if (nav === 'develop' && a.category !== 'develop') return false
      if (nav === 'utilities' && a.category !== 'utilities') return false
      if (nav === 'installed' && !isAppInstalledLocally(a)) return false
      if (nav === 'updates' && !updatableApps.some((u) => u.appId === a.appId)) return false
      if (!q) return true
      return (
        a.name.toLowerCase().includes(q) ||
        a.appId.toLowerCase().includes(q) ||
        (a.author ?? '').toLowerCase().includes(q) ||
        (a.tagline ?? '').toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
      )
    })
  }, [mergedApps, nav, sourceFilter, search, installedMap, externalDetected, updatableApps])

  const storyApps = useMemo(() => {
    const a1 = mergedApps.find((a) => a.appId === 'media-ai-studio')
    const a2 = mergedApps.find((a) => a.appId === 'claude-desktop') ?? mergedApps[1]
    return [a1, a2].filter((x): x is CatalogApp => Boolean(x))
  }, [mergedApps])

  const topChartApps = useMemo(() => {
    return [...mergedApps]
      .sort((a, b) => (b.downloadsCount ?? 0) - (a.downloadsCount ?? 0))
      .slice(0, 9)
  }, [mergedApps])

  const nativeSpotlight = useMemo(
    () => mergedApps.filter((a) => a.listingType === 'okaybase'),
    [mergedApps],
  )

  const agentSpotlight = useMemo(
    () => mergedApps.filter((a) => a.category === 'agents').slice(0, 8),
    [mergedApps],
  )

  const detailApp = useMemo(
    () => (selectedAppId ? mergedApps.find((a) => a.appId === selectedAppId) ?? null : null),
    [selectedAppId, mergedApps],
  )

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
      showToast('请先登录商店账号后再发表评价')
      return
    }
    setRevTitle('')
    setRevBody('')
    setShowReviewForm(false)
    showToast('感谢您的评分与评价')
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
          ...(subMacUrl.trim().length > 8
            ? { macos: { kind: subMacKind, url: subMacUrl.trim() } }
            : {}),
          ...(subWinUrl.trim().length > 8
            ? { windows: { kind: 'webpage', url: subWinUrl.trim() } }
            : {}),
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
    await window.okayHostShell.setAuthSession({ token: json.accessToken, user: json.user })
    setAuthUser(json.user)
    setShowSettings(false)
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
            placeholder="搜索应用与 Agent"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setSelectedAppId(null)
            }}
          />
          {search && (
            <button className="search-clear" onClick={() => setSearch('')} aria-label="清除搜索">
              <XCircleIcon size={14} />
            </button>
          )}
        </div>

        <nav className="nav-list">
          {(
            [
              ['discover', '探索', <StarIcon key="s" size={16} />],
              ['agents', 'AI Agent', <SparklesIcon key="a" size={16} />],
              ['create', '创作', <PaintbrushIcon key="c" size={16} />],
              ['develop', '开发', <HammerIcon key="d" size={16} />],
              ['utilities', '效率', <BoltIcon key="u" size={16} />],
              ['updates', '更新', <DownloadCircleIcon key="up" size={16} />],
              ['installed', '已安装', <InstalledIcon key="i" size={15} />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              className={`nav-row ${nav === id && !selectedAppId ? 'active' : ''}`}
              data-testid={`nav-${id}`}
              onClick={() => {
                setNav(id)
                setSelectedAppId(null)
              }}
            >
              <span className="nav-row-left">
                <span className="nav-icon">{icon}</span>
                <span>{label}</span>
              </span>
              {id === 'installed' && installedCount > 0 && (
                <span className="nav-count">{installedCount}</span>
              )}
              {id === 'updates' && updatableApps.length > 0 && (
                <span className="nav-count" style={{ color: '#ff3b30', fontWeight: 700 }}>
                  {updatableApps.length}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <button className="sidebar-submit-btn" onClick={() => setShowSubmit(true)}>
          <PlusSquareIcon size={15} />
          <span>提交或上架应用</span>
        </button>

        <button className="profile-btn" onClick={() => setShowSettings(true)}>
          <div className="profile-avatar">
            {(authUser?.name ?? authUser?.email ?? 'U').slice(0, 1).toUpperCase()}
          </div>
          <div className="profile-meta">
            <div className="profile-name">
              {authUser ? authUser.name || authUser.email.split('@')[0] : '登录账号'}
            </div>
            <div className="profile-sub">
              {authUser ? (balance ? `${balance.available} 积分可用` : authUser.email) : 'OkayBase 商店账号'}
            </div>
          </div>
        </button>
      </aside>

      <main className="main-canvas">
        <header className="topbar-drag">
          <div className="topbar-left">
            {detailApp && (
              <button className="back-link" onClick={() => setSelectedAppId(null)}>
                <ChevronLeftIcon size={16} />
                <span>返回</span>
              </button>
            )}
          </div>
          <div className="topbar-right">
            <button className="icon-action-btn" onClick={() => void refreshAll()} title="刷新">
              <RefreshIcon size={15} />
            </button>
          </div>
        </header>

        <div className="main-scroll">
          <div className="content-container">
            {detailApp ? (
              <div>
                <div className="detail-hero">
                  <AppIcon
                    appId={detailApp.appId}
                    name={detailApp.name}
                    accentColor={detailApp.accentColor}
                    size={118}
                  />
                  <div className="detail-hero-meta">
                    <div className="detail-name-row">
                      <h1 className="detail-name">{detailApp.name}</h1>
                      <span className={`mini-tag ${detailApp.listingType === 'okaybase' ? 'native' : 'ext'}`}>
                        {detailApp.listingType === 'okaybase' ? 'OkayBase 原生' : '官方外部源'}
                      </span>
                    </div>
                    <p className="detail-tagline">{detailApp.tagline || detailApp.description}</p>
                    <div className="detail-actions">
                      {renderStoreButton(detailApp, 'solid')}
                      {detailApp.homepageUrl && (
                        <button
                          className="store-pill subtle"
                          onClick={() => void window.okayHostShell.openExternalUrl(detailApp.homepageUrl!)}
                        >
                          <span>官方网站</span>
                          <ArrowUpRightIcon size={12} />
                        </button>
                      )}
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
                                showToast(res.removed ? `已卸载 ${detailApp.name}` : `已在访达打开 ${detailApp.name}`)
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
                      <div className="detail-progress-note">
                        {installProgress[detailApp.appId]!.message}
                      </div>
                    )}
                    {detailApp.listingType === 'okaybase' && nativeApps[detailApp.appId]?.bundlePath && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 10 }}>
                        已作为独立 macOS 应用安装至：{nativeApps[detailApp.appId]!.bundlePath}
                      </div>
                    )}
                  </div>
                </div>

                <div className="detail-specs">
                  <div className="spec-col">
                    <div className="spec-label">评分与评价</div>
                    <div className="spec-val">{detailApp.ratingAvg?.toFixed(1) ?? '4.9'} ★</div>
                    <div className="spec-sub">{detailApp.ratingCount ?? reviews.length} 条评分</div>
                  </div>
                  <div className="spec-col">
                    <div className="spec-label">类别</div>
                    <div className="spec-val">
                      {CATEGORY_LABELS[detailApp.category ?? 'utilities'] ?? '效率工具'}
                    </div>
                    <div className="spec-sub">
                      {detailApp.listingType === 'external' ? '主流精选软件' : '跨端统一架构'}
                    </div>
                  </div>
                  <div className="spec-col">
                    <div className="spec-label">版本</div>
                    <div className="spec-val">{detailApp.latestVersion}</div>
                    <div className="spec-sub">最新正式版</div>
                  </div>
                  <div className="spec-col">
                    <div className="spec-label">支持平台</div>
                    <div className="spec-val">
                      {detailApp.listingType === 'okaybase'
                        ? 'Mac / Win / Web'
                        : [
                            detailApp.platforms?.macos ? 'macOS' : '',
                            detailApp.platforms?.windows ? 'Windows' : '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'macOS'}
                    </div>
                    <div className="spec-sub">
                      {detailApp.platforms?.macos?.sizeLabel ?? '开箱即用'}
                    </div>
                  </div>
                </div>

                {(detailApp.screenshots?.length ?? 0) > 0 && (
                  <div className="detail-section">
                    <h3>预览截图</h3>
                    <div className="screenshot-strip">
                      {detailApp.screenshots!.map((src, idx) => {
                        const fullUrl = resolveAssetUrl(cloudUrl, src)
                        return (
                          <img
                            key={idx}
                            className="screenshot-thumb"
                            src={fullUrl}
                            alt={`${detailApp.name} 预览 ${idx + 1}`}
                            onClick={() => setLightboxUrl(fullUrl)}
                          />
                        )
                      })}
                    </div>
                  </div>
                )}

                {detailApp.releaseNotes && (
                  <div className="detail-section">
                    <h3>新功能 ({detailApp.latestVersion})</h3>
                    <pre className="release-notes-pre">{detailApp.releaseNotes}</pre>
                  </div>
                )}

                <div className="detail-section">
                  <h3>简介</h3>
                  <p className="detail-desc">{detailApp.description}</p>
                  <div className="feature-rows">
                    {(detailApp.features ?? []).map((feat, idx) => (
                      <div key={idx} className="feature-row">
                        <CheckCircleIcon size={16} />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="detail-section">
                  <div className="reviews-header">
                    <h3 style={{ margin: 0 }}>评分及评论</h3>
                    <button
                      className="store-pill subtle"
                      onClick={() => setShowReviewForm((v) => !v)}
                    >
                      {showReviewForm ? '收起' : '撰写评论'}
                    </button>
                  </div>

                  {showReviewForm && (
                    <div className="review-card" style={{ marginBottom: 16 }}>
                      <div style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'center' }}>
                        <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>评分：</span>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            onClick={() => setRevRating(star)}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              fontSize: 18,
                              cursor: 'pointer',
                              color: star <= revRating ? '#F59E0B' : '#D1D5DB',
                              padding: 0,
                            }}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                      <input
                        className="sheet-input"
                        placeholder="标题（例如：很顺手，一键装进应用程序）"
                        value={revTitle}
                        onChange={(e) => setRevTitle(e.target.value)}
                      />
                      <textarea
                        className="sheet-textarea"
                        placeholder="写下你的使用体验…"
                        value={revBody}
                        onChange={(e) => setRevBody(e.target.value)}
                      />
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button className="store-pill solid" onClick={() => void submitReview()}>
                          发布评价
                        </button>
                      </div>
                    </div>
                  )}

                  {reviews.length === 0 ? (
                    <p style={{ fontSize: 13, color: 'var(--text-tertiary)', margin: 0 }}>
                      暂无文字评论，欢迎成为第一位评价者。
                    </p>
                  ) : (
                    <div className="reviews-grid">
                      {reviews.map((rev) => (
                        <div key={rev.id} className="review-card">
                          <div className="review-top">
                            <span className="review-title">{rev.title}</span>
                            <span className="review-stars">
                              {'★'.repeat(rev.rating)}
                              {'☆'.repeat(5 - rev.rating)}
                            </span>
                          </div>
                          <p className="review-body">{rev.body}</p>
                          <div className="review-author">
                            {rev.authorName} · {new Date(rev.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <div className="page-header-row">
                  <h1 className="page-heading">
                    {search.trim()
                      ? `搜索 “${search.trim()}”`
                      : nav === 'discover'
                        ? '探索'
                        : nav === 'agents'
                          ? 'AI Agent'
                          : nav === 'create'
                            ? '创作'
                            : nav === 'develop'
                              ? '开发'
                              : nav === 'utilities'
                                ? '效率'
                                : nav === 'updates'
                                  ? '更新'
                                  : '已安装'}
                  </h1>

                  {(nav !== 'discover' || search.trim()) && (
                    <div className="filter-pills">
                      {(
                        [
                          ['all', '全部'],
                          ['okaybase', 'OkayBase 原生'],
                          ['external', '外部主流软件'],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          className={`filter-pill ${sourceFilter === k ? 'active' : ''}`}
                          onClick={() => setSourceFilter(k)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {nav === 'discover' && !search.trim() ? (
                  loadingCatalog && mergedApps.length === 0 ? (
                    <div className="empty-state">
                      <p style={{ fontSize: 14, color: 'var(--text-tertiary)' }}>正在加载商店目录…</p>
                    </div>
                  ) : (
                  <div>
                    {storyApps.length > 0 && (
                      <div className="story-grid">
                        {storyApps.map((app, idx) => (
                          <div
                            key={app.appId}
                            className="story-card"
                            data-testid={`story-${app.appId}`}
                            onClick={() => setSelectedAppId(app.appId)}
                          >
                            <StoryArtwork appId={app.appId} />
                            <div className="story-top">
                              <div className="story-kicker">
                                {idx === 0 ? '编辑精选 · 原生跨端' : '热门生态 · AI Agent'}
                              </div>
                              <h2 className="story-title">{app.name}</h2>
                              <p className="story-subtitle">{app.tagline || app.description}</p>
                            </div>
                            <div className="story-footer">
                              <AppIcon
                                appId={app.appId}
                                name={app.name}
                                accentColor={app.accentColor}
                                size={42}
                              />
                              <div className="story-footer-text">
                                <div className="story-footer-name">{app.name}</div>
                                <div className="story-footer-sub">
                                  {CATEGORY_LABELS[app.category ?? 'utilities'] ?? '桌面应用'}
                                </div>
                              </div>
                              {renderStoreButton(app, 'translucent')}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="section-block">
                      <div className="section-bar">
                        <h2 className="section-heading">本周热门榜</h2>
                        <button className="section-link" onClick={() => setNav('agents')}>
                          查看全部 {mergedApps.length} 款 →
                        </button>
                      </div>
                      <div className="chart-grid-3">
                        {topChartApps.map((app, idx) => (
                          <div
                            key={app.appId}
                            className="app-row"
                            data-testid={`app-row-${app.appId}`}
                            onClick={() => setSelectedAppId(app.appId)}
                          >
                            <span className="rank-num">{idx + 1}</span>
                            <AppIcon
                              appId={app.appId}
                              name={app.name}
                              accentColor={app.accentColor}
                              size={44}
                            />
                            <div className="app-row-body">
                              <div className="app-row-title-line">
                                <span className="app-row-title">{app.name}</span>
                              </div>
                              <div className="app-row-sub">{app.tagline || app.description}</div>
                            </div>
                            {renderStoreButton(app, 'subtle')}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="section-block">
                      <div className="section-bar">
                        <h2 className="section-heading">OkayBase 原生架构应用</h2>
                      </div>
                      <div className="app-rows-grid">
                        {nativeSpotlight.map((app) => (
                          <div
                            key={app.appId}
                            className="app-row"
                            onClick={() => setSelectedAppId(app.appId)}
                          >
                            <AppIcon
                              appId={app.appId}
                              name={app.name}
                              accentColor={app.accentColor}
                              size={56}
                            />
                            <div className="app-row-body">
                              <div className="app-row-title-line">
                                <span className="app-row-title">{app.name}</span>
                                <span className="mini-tag native">原生架构</span>
                              </div>
                              <div className="app-row-sub">{app.tagline || app.description}</div>
                            </div>
                            {renderStoreButton(app, 'subtle')}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="section-block">
                      <div className="section-bar">
                        <h2 className="section-heading">主流 AI Agent 与大模型工作台</h2>
                        <button className="section-link" onClick={() => setNav('agents')}>
                          全部 AI Agent →
                        </button>
                      </div>
                      <div className="app-rows-grid">
                        {agentSpotlight.map((app) => (
                          <div
                            key={app.appId}
                            className="app-row"
                            onClick={() => setSelectedAppId(app.appId)}
                          >
                            <AppIcon
                              appId={app.appId}
                              name={app.name}
                              accentColor={app.accentColor}
                              size={56}
                            />
                            <div className="app-row-body">
                              <div className="app-row-title-line">
                                <span className="app-row-title">{app.name}</span>
                                <span className="mini-tag ext">{app.author}</span>
                              </div>
                              <div className="app-row-sub">{app.tagline || app.description}</div>
                            </div>
                            {renderStoreButton(app, 'subtle')}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  )
                ) : filteredApps.length === 0 ? (
                  <div className="empty-state">
                    <p style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>
                      {nav === 'updates'
                        ? '所有应用均已是最新版本'
                        : nav === 'installed'
                          ? '本机暂未检测到已安装的应用'
                          : '未找到匹配的应用'}
                    </p>
                    <p style={{ fontSize: 13 }}>
                      前往「探索」页获取原生或外部主流 AI 应用，已安装软件会自动识别。
                    </p>
                  </div>
                ) : (
                  <div className="app-rows-grid">
                    {filteredApps.map((app) => (
                      <div
                        key={app.appId}
                        className="app-row"
                        data-testid={`app-row-${app.appId}`}
                        onClick={() => setSelectedAppId(app.appId)}
                      >
                        <AppIcon
                          appId={app.appId}
                          name={app.name}
                          accentColor={app.accentColor}
                          size={56}
                        />
                        <div className="app-row-body">
                          <div className="app-row-title-line">
                            <span className="app-row-title">{app.name}</span>
                            <span className={`mini-tag ${app.listingType === 'okaybase' ? 'native' : 'ext'}`}>
                              {app.listingType === 'okaybase' ? '原生' : '外部源'}
                            </span>
                          </div>
                          <div className="app-row-sub">{app.tagline || app.description}</div>
                        </div>
                        {renderStoreButton(app, 'subtle')}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {lightboxUrl && (
        <div className="lightbox-backdrop" onClick={() => setLightboxUrl(null)}>
          <img className="lightbox-img" src={lightboxUrl} alt="预览大图" />
        </div>
      )}

      {toast && <div className="toast-float">{toast}</div>}

      {showSubmit && (
        <div className="sheet-backdrop" onClick={() => setShowSubmit(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-header">
              <h3 className="sheet-title">提交外部软件至商店市场</h3>
              <button className="icon-action-btn" onClick={() => setShowSubmit(false)}>
                <XCircleIcon size={18} />
              </button>
            </div>
            <label className="sheet-label">应用名称</label>
            <input className="sheet-input" placeholder="例如：Windsurf" value={subName} onChange={(e) => setSubName(e.target.value)} />
            <label className="sheet-label">唯一标识 (appId)</label>
            <input className="sheet-input" placeholder="小写字母与短横线，如 my-agent" value={subId} onChange={(e) => setSubId(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label className="sheet-label">分类</label>
                <select className="sheet-input" value={subCat} onChange={(e) => setSubCat(e.target.value as typeof subCat)}>
                  <option value="agents">AI Agent</option>
                  <option value="develop">开发工具</option>
                  <option value="create">创作工具</option>
                  <option value="utilities">效率工具</option>
                </select>
              </div>
              <div>
                <label className="sheet-label">开发商</label>
                <input className="sheet-input" placeholder="组织或作者" value={subAuthor} onChange={(e) => setSubAuthor(e.target.value)} />
              </div>
            </div>
            <label className="sheet-label">一句话简介</label>
            <input className="sheet-input" placeholder="突出核心特点" value={subTagline} onChange={(e) => setSubTagline(e.target.value)} />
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
            <label className="sheet-label">Windows 下载地址（可选）</label>
            <input className="sheet-input" value={subWinUrl} onChange={(e) => setSubWinUrl(e.target.value)} />
            <label className="sheet-label">详细介绍</label>
            <textarea className="sheet-textarea" placeholder="介绍软件功能与亮点" value={subDesc} onChange={(e) => setSubDesc(e.target.value)} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="store-pill subtle" onClick={() => setShowSubmit(false)}>取消</button>
              <button className="store-pill solid" onClick={() => void submitExternalListing()}>提交上架</button>
            </div>
          </div>
        </div>
      )}

      {showSettings && (
        <div className="sheet-backdrop" onClick={() => setShowSettings(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-header">
              <h3 className="sheet-title">账户与偏好设置</h3>
              <button className="icon-action-btn" onClick={() => setShowSettings(false)}>
                <XCircleIcon size={18} />
              </button>
            </div>

            <div className="sheet-tabs">
              <button className={`sheet-tab ${settingsTab === 'account' ? 'active' : ''}`} onClick={() => setSettingsTab('account')}>
                商店账号
              </button>
              <button className={`sheet-tab ${settingsTab === 'system' ? 'active' : ''}`} onClick={() => setSettingsTab('system')}>
                存储与开发者
              </button>
            </div>

            {settingsTab === 'account' ? (
              <div>
                <label className="sheet-label">邮箱</label>
                <input className="sheet-input" value={email} onChange={(e) => setEmail(e.target.value)} />
                <label className="sheet-label">密码</label>
                <input className="sheet-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                  <button className="store-pill subtle" onClick={() => setShowSettings(false)}>取消</button>
                  <button className="store-pill solid" onClick={() => void signIn()}>登录</button>
                </div>
              </div>
            ) : (
              <div>
                <div className="sheet-row-box">
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>OkayBase App Store 本机应用</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                      安装到 ~/Applications，可在 Spotlight / 启动台直接打开
                    </div>
                  </div>
                  <button
                    className="store-pill subtle"
                    onClick={async () => {
                      const res = await window.okayHostShell.installStoreToApplications()
                      setShowSettings(false)
                      showToast(`商店已安装至 ${res.bundlePath}`)
                    }}
                  >
                    安装到本机
                  </button>
                </div>

                <div className="sheet-row-box">
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>本地应用缓存与环境</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                      已占用{' '}
                      {storageStats
                        ? formatBytes(storageStats.cas.totalBytes + storageStats.toolchains.venvsBytes)
                        : '—'}
                    </div>
                  </div>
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
                </div>

                <label className="sheet-label">导入本地开发者包 (.okpkg)</label>
                <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                  <input
                    className="sheet-input"
                    style={{ marginBottom: 0, flex: 1 }}
                    placeholder="选择编译后的 dist-okpkg 目录"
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
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    className="store-pill solid"
                    disabled={!sideloadDir.trim()}
                    onClick={async () => {
                      const res = (await window.okayHostShell.call('packages.installFromLocalDir', {
                        pkgDir: sideloadDir.trim(),
                      })) as { appId: string }
                      setShowSettings(false)
                      setNav('installed')
                      showToast(`已导入 ${res.appId}`)
                      await refreshAll()
                    }}
                  >
                    安装本地包
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<AppStoreShell />)
