import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AppIcon } from './AppIcons.js'
import './styles.css'

interface ShellBridge {
  call: (method: string, params?: Record<string, unknown>) => Promise<unknown>
  launchApp: (appId: string) => Promise<void>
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

interface CatalogApp {
  appId: string
  name: string
  description: string
  tagline?: string
  category?: 'create' | 'develop' | 'agents' | 'utilities'
  accentColor?: string
  features?: string[]
  author?: string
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
    permissions: string[]
    runtimes: Record<string, unknown>
  }
}

type NavTab = 'discover' | 'create' | 'develop' | 'installed' | 'runtimes' | 'security'

const PERM_LABELS: Record<string, { title: string; desc: string }> = {
  'fs:workspace': { title: '授权工作区读写', desc: '仅可访问你选中的文件夹，禁止越界读取系统' },
  'tool:ffmpeg': { title: '托管 FFmpeg 引擎', desc: '调用基座共享的本地音视频处理引擎' },
  'tool:python': { title: '隔离 Python 环境', desc: '通过 uv 创建独立虚拟环境执行本地脚本' },
  'ai:chat': { title: 'AI 网关与 BYOK', desc: '通过宿主代理调用大模型，应用无法接触密钥' },
  'db:sync': { title: '跨端数据同步', desc: '本地 PGlite 离线写入并自动与云端 Postgres 同步' },
  'tool:mcp': { title: '本机 MCP 桥接', desc: '向外暴露或连接本机标准 MCP 工具' },
}

const TRUST_LABELS: Record<string, string> = {
  official: '官方精选',
  verified: '平台认证',
  community: '社区应用',
  'local-dev': '本地调试',
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function AppStoreShell() {
  const [nav, setNav] = useState<NavTab>('discover')
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [installed, setInstalled] = useState<InstalledApp[]>([])
  const [catalog, setCatalog] = useState<CatalogApp[]>([])
  const [busyAppId, setBusyAppId] = useState<string | null>(null)
  const [cloudUrl, setCloudUrl] = useState('http://127.0.0.1:4100')
  const [authUser, setAuthUser] = useState<{ id: string; email: string; name?: string } | null>(null)
  const [balance, setBalance] = useState<{ balance: number; available: number } | null>(null)
  const [grants, setGrants] = useState<Record<string, { permissions: string[]; workspaces: string[] }>>({})
  const [auditLogs, setAuditLogs] = useState<
    Array<{ ts: string; appId: string; action: string; permission?: string; ok: boolean; durationMs: number }>
  >([])
  const [storageStats, setStorageStats] = useState<{
    cas: { blobCount: number; totalBytes: number }
    toolchains: { runtimesBytes: number; venvsBytes: number; uvCacheBytes: number }
    runtimes: Array<{ tool: string; version: string; resolvedPath: string | null }>
  } | null>(null)
  const [aiState, setAiState] = useState<{
    hasPlatformToken: boolean
    hasByokOpenAi: boolean
    budget: { maxCreditsPerTask: number; maxCreditsPerDay: number }
    spendToday: number
  } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [showAccountModal, setShowAccountModal] = useState(false)
  const [showSideloadModal, setShowSideloadModal] = useState(false)
  const [email, setEmail] = useState('dev@okaybase.ai')
  const [password, setPassword] = useState('password123')
  const [byokKey, setByokKey] = useState('')
  const [sideloadDir, setSideloadDir] = useState('')

  const installedMap = useMemo(() => {
    const map = new Map<string, InstalledApp>()
    for (const app of installed) map.set(app.appId, app)
    return map
  }, [installed])

  const refreshAll = async () => {
    const [cfg, appsList, grantsMap, logs, stats, ai, bal] = await Promise.all([
      window.okayHostShell.getConfig(),
      window.okayHostShell.call('packages.listInstalled') as Promise<InstalledApp[]>,
      window.okayHostShell.call('permissions.listAll') as Promise<typeof grants>,
      window.okayHostShell.call('audit.query', { limit: 40 }) as Promise<typeof auditLogs>,
      window.okayHostShell.call('cas.stats') as Promise<typeof storageStats>,
      window.okayHostShell.call('ai.getState') as Promise<typeof aiState>,
      window.okayHostShell.getBalance(),
    ])
    setCloudUrl(cfg.cloudUrl)
    if (cfg.user) setAuthUser(cfg.user)
    setInstalled(appsList)
    setGrants(grantsMap)
    setAuditLogs(logs)
    setStorageStats(stats)
    setAiState(ai)
    setBalance(bal)

    try {
      const catRes = await fetch(`${cfg.cloudUrl}/api/registry/catalog`)
      if (catRes.ok) {
        const j = (await catRes.json()) as { apps: CatalogApp[] }
        setCatalog(j.apps)
      }
    } catch {
      // Offline mode continues cleanly with installed apps
    }
  }

  // Initial load + seamless auto sign-in for local dev account if local cloud is running
  useEffect(() => {
    void (async () => {
      const cfg = await window.okayHostShell.getConfig()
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
            await window.okayHostShell.setAuthSession({ token: json.accessToken, user: json.user })
            setAuthUser(json.user)
          }
        } catch {
          // Ignore if offline
        }
      }
      await refreshAll()
    })()
  }, [])

  const installOrUpdateApp = async (appId: string, e?: React.MouseEvent) => {
    e?.stopPropagation()
    setBusyAppId(appId)
    try {
      const res = (await window.okayHostShell.call('packages.installFromRegistry', {
        appId,
        cloudUrl,
      })) as { version: string; downloadedBlobs: number; reusedBlobs: number }
      setToast(
        `已完成安装 ${appId}@${res.version}（下载 ${res.downloadedBlobs} 个变更块，复用缓存 ${res.reusedBlobs} 个）`,
      )
      await refreshAll()
    } catch (err) {
      setToast(`安装失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusyAppId(null)
    }
  }

  const launchApp = async (appId: string, e?: React.MouseEvent) => {
    e?.stopPropagation()
    setBusyAppId(appId)
    try {
      await window.okayHostShell.launchApp(appId)
      await refreshAll()
    } catch (err) {
      setToast(`启动失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusyAppId(null)
    }
  }

  const renderActionButton = (item: { appId: string; latestVersion?: string }, whiteStyle = false) => {
    const inst = installedMap.get(item.appId)
    const isBusy = busyAppId === item.appId
    if (isBusy) {
      return (
        <button className={`pill-btn ${whiteStyle ? 'white' : 'secondary'}`} disabled>
          处理中…
        </button>
      )
    }
    if (!inst) {
      return (
        <button
          className={`pill-btn ${whiteStyle ? 'white' : 'primary'}`}
          onClick={(e) => void installOrUpdateApp(item.appId, e)}
        >
          获取
        </button>
      )
    }
    if (item.latestVersion && inst.currentVersion !== item.latestVersion) {
      return (
        <button
          className={`pill-btn ${whiteStyle ? 'white' : 'secondary'}`}
          onClick={(e) => void installOrUpdateApp(item.appId, e)}
        >
          更新
        </button>
      )
    }
    return (
      <button
        className={`pill-btn ${whiteStyle ? 'white' : 'secondary'}`}
        onClick={(e) => void launchApp(item.appId, e)}
      >
        打开
      </button>
    )
  }

  // Merge catalog & local-only installed apps for display
  const mergedStoreApps = useMemo(() => {
    const byId = new Map<string, CatalogApp>()
    for (const c of catalog) byId.set(c.appId, c)
    for (const inst of installed) {
      if (!byId.has(inst.appId)) {
        byId.set(inst.appId, {
          appId: inst.appId,
          name: inst.manifest.name,
          description: inst.manifest.description,
          tagline: inst.manifest.tagline,
          category: inst.manifest.category,
          accentColor: inst.manifest.accentColor,
          features: inst.manifest.features,
          author: inst.manifest.author,
          latestVersion: inst.currentVersion,
          trust: inst.trust,
          permissions: inst.manifest.permissions,
          runtimes: inst.manifest.runtimes,
        })
      }
    }
    return Array.from(byId.values())
  }, [catalog, installed])

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase()
    return mergedStoreApps.filter((a) => {
      if (nav === 'create' && a.category !== 'create') return false
      if (nav === 'develop' && a.category !== 'develop') return false
      if (nav === 'installed' && !installedMap.has(a.appId)) return false
      if (!q) return true
      return (
        a.name.toLowerCase().includes(q) ||
        a.appId.toLowerCase().includes(q) ||
        (a.tagline ?? '').toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
      )
    })
  }, [mergedStoreApps, nav, search, installedMap])

  const heroApp = useMemo(
    () => mergedStoreApps.find((a) => a.appId === 'media-ai-studio') ?? mergedStoreApps[0],
    [mergedStoreApps],
  )

  const detailApp = useMemo(() => {
    if (!selectedAppId) return null
    return mergedStoreApps.find((a) => a.appId === selectedAppId) ?? null
  }, [selectedAppId, mergedStoreApps])

  const signIn = async () => {
    const resp = await fetch(`${cloudUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, deviceId: 'desktop-host' }),
    })
    if (!resp.ok) {
      setToast(`登录失败：${await resp.text()}`)
      return
    }
    const json = (await resp.json()) as {
      accessToken: string
      user: { id: string; email: string; name?: string }
    }
    await window.okayHostShell.setAuthSession({ token: json.accessToken, user: json.user })
    setAuthUser(json.user)
    setShowAccountModal(false)
    setToast(`已登录账号 ${json.user.email}`)
    await refreshAll()
  }

  return (
    <div className="store-shell">
      <aside className="sidebar">
        <div className="sidebar-drag">
          <span className="brand-pill">OkayBase</span>
        </div>

        <div className="search-box">
          <svg className="search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            className="search-input"
            placeholder="搜索 AI 应用与工具"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setSelectedAppId(null)
            }}
          />
        </div>

        <div className="nav-section-label">商店市场</div>
        <button
          className={`nav-item ${nav === 'discover' && !selectedAppId ? 'active' : ''}`}
          onClick={() => {
            setNav('discover')
            setSelectedAppId(null)
          }}
        >
          <span className="nav-item-left">✨ 探索发现</span>
        </button>
        <button
          className={`nav-item ${nav === 'create' && !selectedAppId ? 'active' : ''}`}
          onClick={() => {
            setNav('create')
            setSelectedAppId(null)
          }}
        >
          <span className="nav-item-left">🎬 创作与媒体</span>
        </button>
        <button
          className={`nav-item ${nav === 'develop' && !selectedAppId ? 'active' : ''}`}
          onClick={() => {
            setNav('develop')
            setSelectedAppId(null)
          }}
        >
          <span className="nav-item-left">💻 开发与效率</span>
        </button>

        <div className="nav-section-label">本机基座</div>
        <button
          className={`nav-item ${nav === 'installed' && !selectedAppId ? 'active' : ''}`}
          onClick={() => {
            setNav('installed')
            setSelectedAppId(null)
          }}
        >
          <span className="nav-item-left">📦 已安装应用</span>
          <span className="nav-badge">{installed.length}</span>
        </button>
        <button
          className={`nav-item ${nav === 'runtimes' && !selectedAppId ? 'active' : ''}`}
          onClick={() => {
            setNav('runtimes')
            setSelectedAppId(null)
          }}
        >
          <span className="nav-item-left">⚙️ 运行环境</span>
        </button>
        <button
          className={`nav-item ${nav === 'security' && !selectedAppId ? 'active' : ''}`}
          onClick={() => {
            setNav('security')
            setSelectedAppId(null)
          }}
        >
          <span className="nav-item-left">🛡️ 权限与审计</span>
        </button>

        <div className="sidebar-spacer" />

        <button className="dev-sideload-link" onClick={() => setShowSideloadModal(true)}>
          + 开发者导入本地 .okpkg
        </button>

        <button className="account-card" onClick={() => setShowAccountModal(true)}>
          <div className="avatar-circle">
            {(authUser?.email ?? 'G').slice(0, 1).toUpperCase()}
          </div>
          <div className="account-meta">
            <div className="account-name">{authUser ? authUser.email : '点击登录账号'}</div>
            <div className="account-sub">
              {balance ? `可用积分：${balance.available}` : authUser ? 'AI 网关已就绪' : '未连接云端'}
            </div>
          </div>
        </button>
      </aside>

      <main className="main-area">
        <div className="main-topbar">
          <div />
          <div className="main-topbar-actions">
            <button className="pill-btn ghost" onClick={() => void refreshAll()}>
              刷新商店
            </button>
          </div>
        </div>

        <div className="main-scroll">
          {toast && (
            <div className="toast-banner">
              <span>{toast}</span>
              <button
                className="pill-btn ghost"
                style={{ padding: '3px 10px', fontSize: 12 }}
                onClick={() => setToast(null)}
              >
                关闭
              </button>
            </div>
          )}

          {detailApp ? (
            <div>
              <button className="back-btn" onClick={() => setSelectedAppId(null)}>
                ← 返回应用商店
              </button>

              <div className="detail-header">
                <AppIcon
                  appId={detailApp.appId}
                  name={detailApp.name}
                  accentColor={detailApp.accentColor}
                  size={96}
                />
                <div style={{ flex: 1 }}>
                  <h1 className="detail-title">{detailApp.name}</h1>
                  <p className="detail-tagline">
                    {detailApp.tagline || detailApp.description} · {detailApp.author ?? 'OkayBase 生态开发者'}
                  </p>
                  <div className="detail-actions">
                    {renderActionButton(detailApp)}
                    {installedMap.has(detailApp.appId) && (
                      <>
                        {installedMap.get(detailApp.appId)!.history.length > 1 && (
                          <button
                            className="pill-btn ghost"
                            onClick={async () => {
                              await window.okayHostShell.call('packages.rollback', {
                                appId: detailApp.appId,
                              })
                              setToast(`已回滚 ${detailApp.name} 至上一版本`)
                              await refreshAll()
                            }}
                          >
                            回滚版本
                          </button>
                        )}
                        <button
                          className="pill-btn danger"
                          onClick={async () => {
                            await window.okayHostShell.call('packages.uninstall', {
                              appId: detailApp.appId,
                            })
                            setToast(`已卸载 ${detailApp.name}`)
                            await refreshAll()
                          }}
                        >
                          卸载
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="info-strip">
                <div className="info-cell">
                  <div className="info-label">版本</div>
                  <div className="info-value">
                    v{installedMap.get(detailApp.appId)?.currentVersion ?? detailApp.latestVersion}
                  </div>
                  <div className="info-sub">支持文件级差分 OTA</div>
                </div>
                <div className="info-cell">
                  <div className="info-label">信任等级</div>
                  <div className="info-value">{TRUST_LABELS[detailApp.trust] ?? detailApp.trust}</div>
                  <div className="info-sub">Ed25519 平台验签</div>
                </div>
                <div className="info-cell">
                  <div className="info-label">托管运行时</div>
                  <div className="info-value">
                    {Object.keys(detailApp.runtimes).length > 0
                      ? Object.keys(detailApp.runtimes).join(' · ').toUpperCase()
                      : '纯前端'}
                  </div>
                  <div className="info-sub">免安装本机环境</div>
                </div>
                <div className="info-cell">
                  <div className="info-label">安全沙箱</div>
                  <div className="info-value">{detailApp.permissions.length} 项权限</div>
                  <div className="info-sub">独立渲染进程隔离</div>
                </div>
              </div>

              <div className="detail-card">
                <h3>应用简介与核心能力</h3>
                <p style={{ margin: '0 0 14px', color: 'var(--text-secondary)', fontSize: 13.5, lineHeight: 1.55 }}>
                  {detailApp.description}
                </p>
                <div className="preview-grid">
                  {(
                    detailApp.features ?? [
                      'Web 与桌面一套代码编译，云端同步数据',
                      '自动挂载基座 FFmpeg / Python 运行时',
                      '所有外部请求经宿主权限审计与限额保护',
                    ]
                  ).map((feat, idx) => (
                    <div key={idx} className="preview-tile">
                      <div className="preview-tile-title">核心特性 {idx + 1}</div>
                      <div className="preview-tile-desc">{feat}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="detail-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h3 style={{ margin: 0 }}>所需权限与工作区目录</h3>
                  {installedMap.has(detailApp.appId) && (
                    <button
                      className="pill-btn ghost"
                      onClick={async () => {
                        const dir = await window.okayHostShell.pickDirectory()
                        if (dir) {
                          await window.okayHostShell.call('permissions.grantWorkspace', {
                            appId: detailApp.appId,
                            dirPath: dir,
                          })
                          setToast(`已授权文件夹：${dir}`)
                          await refreshAll()
                        }
                      }}
                    >
                      更改/添加工作区文件夹
                    </button>
                  )}
                </div>

                {grants[detailApp.appId]?.workspaces?.length ? (
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 12 }}>
                    已授权工作区：{grants[detailApp.appId]!.workspaces.join(' , ')}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 12 }}>
                    首次点击「打开」时将自动分配独立沙箱工作区，也可手动指定任意本机目录。
                  </div>
                )}

                <div className="perm-list">
                  {detailApp.permissions.map((perm) => {
                    const info = PERM_LABELS[perm] ?? { title: perm, desc: '宿主受控能力' }
                    return (
                      <div key={perm} className="perm-item">
                        <div>
                          <div style={{ fontWeight: 600 }}>{info.title}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{info.desc}</div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          ) : nav === 'runtimes' ? (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                <h1 className="page-title" style={{ margin: 0 }}>运行环境与存储共享池</h1>
                <button
                  className="pill-btn secondary"
                  onClick={async () => {
                    const res = (await window.okayHostShell.call('cas.gc')) as {
                      removedBlobs: number
                      freedBytes: number
                    }
                    setToast(`清理完成：释放 ${res.removedBlobs} 个未引用文件块（${formatBytes(res.freedBytes)}）`)
                    await refreshAll()
                  }}
                >
                  清理未引用缓存
                </button>
              </div>

              <div className="stat-grid">
                <div className="stat-card">
                  <div className="stat-label">CAS 内容寻址缓存</div>
                  <div className="stat-value">
                    {storageStats ? formatBytes(storageStats.cas.totalBytes) : '—'}
                  </div>
                  <div className="info-sub">{storageStats?.cas.blobCount ?? 0} 个去重文件块</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">应用隔离 Python Venv</div>
                  <div className="stat-value">
                    {storageStats ? formatBytes(storageStats.toolchains.venvsBytes) : '—'}
                  </div>
                  <div className="info-sub">uv 硬链接共享包缓存</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">已接入原生工具链</div>
                  <div className="stat-value">{storageStats?.runtimes.length ?? 0} 个</div>
                  <div className="info-sub">所有应用免安装共享</div>
                </div>
              </div>

              <div className="detail-card">
                <h3>基座托管运行时列表</h3>
                <table className="audit-table">
                  <thead>
                    <tr>
                      <th>工具链</th>
                      <th>版本</th>
                      <th>本机解析路径</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(storageStats?.runtimes ?? []).map((rt) => (
                      <tr key={`${rt.tool}-${rt.version}`}>
                        <td style={{ fontWeight: 600 }}>{rt.tool}</td>
                        <td>{rt.version}</td>
                        <td style={{ color: 'var(--text-secondary)', fontFamily: 'monospace', fontSize: 12 }}>
                          {rt.resolvedPath ?? '按需从 R2 拉取'}
                        </td>
                        <td>
                          <span className={`status-dot ${rt.resolvedPath ? 'ok' : 'err'}`} />
                          {rt.resolvedPath ? '就绪' : '未下载'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : nav === 'security' ? (
            <div>
              <h1 className="page-title">安全沙箱与审计日志</h1>

              <div className="detail-card">
                <h3>应用授权概览</h3>
                {Object.keys(grants).length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>暂无已授权应用，安装并运行应用后将在此展示。</p>
                ) : (
                  <table className="audit-table">
                    <thead>
                      <tr>
                        <th>应用 ID</th>
                        <th>已授予权限</th>
                        <th>工作区目录</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(grants).map(([appId, g]) => (
                        <tr key={appId}>
                          <td style={{ fontWeight: 600 }}>{appId}</td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {g.permissions.map((p) => (
                                <span key={p} className="runtime-chip">
                                  {PERM_LABELS[p]?.title ?? p}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                            {g.workspaces.join(', ') || '未绑定'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="detail-card">
                <h3>近期本地调用审计</h3>
                <table className="audit-table">
                  <thead>
                    <tr>
                      <th>状态</th>
                      <th>应用</th>
                      <th>调用动作</th>
                      <th>耗时</th>
                      <th>时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map((log, i) => (
                      <tr key={i}>
                        <td>
                          <span className={`status-dot ${log.ok ? 'ok' : 'err'}`} />
                          {log.ok ? '通过' : '拦截'}
                        </td>
                        <td style={{ fontWeight: 600 }}>{log.appId}</td>
                        <td>{log.action}</td>
                        <td>{log.durationMs} ms</td>
                        <td style={{ color: 'var(--text-secondary)' }}>
                          {new Date(log.ts).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                    {auditLogs.length === 0 && (
                      <tr>
                        <td colSpan={5} style={{ color: 'var(--text-secondary)' }}>
                          还没有执行记录
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div>
              <h1 className="page-title">
                {nav === 'discover'
                  ? '探索 AI 应用'
                  : nav === 'create'
                    ? '创作与媒体'
                    : nav === 'develop'
                      ? '开发与效率'
                      : '已安装应用'}
              </h1>

              {nav === 'discover' && !search.trim() && heroApp && (
                <div className="hero-card" onClick={() => setSelectedAppId(heroApp.appId)}>
                  <div>
                    <div className="hero-kicker">编辑精选 · 统一 Web + 桌面本地运行</div>
                    <h2 className="hero-title">{heroApp.name}</h2>
                    <p className="hero-desc">
                      {heroApp.tagline || heroApp.description} — 一份 TypeScript 代码同时运行于浏览器与桌面端，开箱直连托管 FFmpeg 与隔离 Python。
                    </p>
                    <div className="hero-chips">
                      <span className="hero-chip">FFmpeg 音频工坊</span>
                      <span className="hero-chip">隔离 uv Python</span>
                      <span className="hero-chip">Postgres 实时同步</span>
                    </div>
                  </div>
                  <div className="hero-right">
                    <AppIcon
                      appId={heroApp.appId}
                      name={heroApp.name}
                      accentColor={heroApp.accentColor}
                      size={88}
                    />
                    {renderActionButton(heroApp, true)}
                  </div>
                </div>
              )}

              <div className="section-header">
                <h3 className="section-title">
                  {search.trim() ? `搜索结果 (${filteredApps.length})` : '精选应用与工具'}
                </h3>
              </div>

              {filteredApps.length === 0 ? (
                <div className="detail-card">
                  <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                    当前分类下暂无应用。你可以切换「探索发现」获取商店应用，或左下角导入本地 `.okpkg`。
                  </p>
                </div>
              ) : (
                <div className="app-grid">
                  {filteredApps.map((app) => (
                    <div
                      key={app.appId}
                      className="app-card"
                      onClick={() => setSelectedAppId(app.appId)}
                    >
                      <AppIcon
                        appId={app.appId}
                        name={app.name}
                        accentColor={app.accentColor}
                        size={60}
                      />
                      <div className="app-card-body">
                        <div className="app-card-title-row">
                          <h4 className="app-card-title">{app.name}</h4>
                          <span className="trust-badge">{TRUST_LABELS[app.trust] ?? app.trust}</span>
                        </div>
                        <p className="app-card-tagline">{app.tagline || app.description}</p>
                        <div className="runtime-chips">
                          {Object.keys(app.runtimes).map((rt) => (
                            <span key={rt} className="runtime-chip">
                              {rt}
                            </span>
                          ))}
                          {app.permissions.includes('ai:chat') && (
                            <span className="runtime-chip">AI 网关</span>
                          )}
                          {app.permissions.includes('db:sync') && (
                            <span className="runtime-chip">云端同步</span>
                          )}
                        </div>
                      </div>
                      {renderActionButton(app)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {showAccountModal && (
        <div className="modal-backdrop" onClick={() => setShowAccountModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginTop: 0, fontSize: 18 }}>账号、积分与 BYOK 密钥</h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 0 }}>
              当前状态：{authUser ? `已登录 ${authUser.email}` : '未登录'}
              {balance ? ` · 剩余 ${balance.available} 积分` : ''}
            </p>
            <label className="field-label">邮箱</label>
            <input className="field-input" value={email} onChange={(e) => setEmail(e.target.value)} />
            <label className="field-label">密码</label>
            <input
              className="field-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
              <button className="pill-btn primary" onClick={() => void signIn()}>
                登录云端账号
              </button>
            </div>

            <hr style={{ border: 'none', borderTop: '1px solid var(--border-hairline)', margin: '14px 0' }} />

            <label className="field-label">
              OpenAI BYOK 密钥（{aiState?.hasByokOpenAi ? '已存入系统钥匙串' : '未配置'}）
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="field-input"
                style={{ marginBottom: 0 }}
                type="password"
                placeholder="sk-..."
                value={byokKey}
                onChange={(e) => setByokKey(e.target.value)}
              />
              <button
                className="pill-btn secondary"
                onClick={async () => {
                  await window.okayHostShell.call('ai.setByokKey', {
                    provider: 'openai',
                    apiKey: byokKey,
                  })
                  setByokKey('')
                  setToast('已保存 BYOK 密钥到系统安全存储')
                  await refreshAll()
                }}
              >
                保存
              </button>
            </div>
            <div style={{ marginTop: 18, textAlign: 'right' }}>
              <button className="pill-btn ghost" onClick={() => setShowAccountModal(false)}>
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {showSideloadModal && (
        <div className="modal-backdrop" onClick={() => setShowSideloadModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginTop: 0, fontSize: 18 }}>开发者导入本地 .okpkg 包</h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 0 }}>
              选择由 <code>okaybase build</code> 构建出的 <code>dist-okpkg</code> 目录直接安装调试。
            </p>
            <label className="field-label">本地包目录</label>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <input
                className="field-input"
                style={{ marginBottom: 0 }}
                placeholder="/path/to/dist-okpkg"
                value={sideloadDir}
                onChange={(e) => setSideloadDir(e.target.value)}
              />
              <button
                className="pill-btn ghost"
                onClick={async () => {
                  const picked = await window.okayHostShell.pickDirectory()
                  if (picked) setSideloadDir(picked)
                }}
              >
                浏览
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="pill-btn ghost" onClick={() => setShowSideloadModal(false)}>
                取消
              </button>
              <button
                className="pill-btn primary"
                onClick={async () => {
                  if (!sideloadDir) return
                  const res = (await window.okayHostShell.call('packages.installFromLocalDir', {
                    pkgDir: sideloadDir,
                  })) as { appId: string; version: string }
                  setShowSideloadModal(false)
                  setToast(`已加载本地开发包 ${res.appId}@${res.version}`)
                  await refreshAll()
                }}
              >
                立即安装
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<AppStoreShell />)
