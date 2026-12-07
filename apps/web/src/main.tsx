import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AppIcon } from './BrandIcons.js'
import { AccountPage } from './pages/AccountPage.js'
import { ComparePage } from './pages/ComparePage.js'
import { DocsPage } from './pages/DocsPage.js'
import { HomePage } from './pages/HomePage.js'
import { StorePage } from './pages/StorePage.js'
import { CLOUD_URL, resolveCloudAsset, type AuthSession, type ReviewItem, type WebCatalogApp } from './types.js'
import './styles.css'

type WebTab = 'home' | 'store' | 'compare' | 'docs' | 'account'

function WebApp() {
  const [tab, setTab] = useState<WebTab>('home')
  const [apps, setApps] = useState<WebCatalogApp[]>([])
  const [selectedApp, setSelectedApp] = useState<WebCatalogApp | null>(null)
  const [reviews, setReviews] = useState<ReviewItem[]>([])
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [session, setSession] = useState<AuthSession | null>(() => {
    try {
      const raw = localStorage.getItem('okaybase_web_session')
      return raw ? (JSON.parse(raw) as AuthSession) : null
    } catch {
      return null
    }
  })

  const updateSession = (next: AuthSession | null) => {
    setSession(next)
    if (next) localStorage.setItem('okaybase_web_session', JSON.stringify(next))
    else localStorage.removeItem('okaybase_web_session')
  }

  const refreshCatalog = async () => {
    try {
      const resp = await fetch(`${CLOUD_URL}/api/registry/catalog`)
      if (resp.ok) {
        const json = (await resp.json()) as { apps: WebCatalogApp[] }
        setApps(json.apps)
      }
    } catch {
      // ignore if offline
    }
  }

  useEffect(() => {
    void refreshCatalog()
    const applyHash = () => {
      const hash = window.location.hash.replace('#', '')
      if (hash === 'store' || hash === 'compare' || hash === 'docs' || hash === 'account') {
        setTab(hash)
      } else if (!hash) {
        setTab('home')
      }
    }
    applyHash()
    window.addEventListener('hashchange', applyHash)
    return () => window.removeEventListener('hashchange', applyHash)
  }, [])

  useEffect(() => {
    if (!selectedApp) {
      setReviews([])
      return
    }
    void fetch(`${CLOUD_URL}/api/registry/apps/${encodeURIComponent(selectedApp.appId)}/reviews`)
      .then((r) => (r.ok ? r.json() : { reviews: [] }))
      .then((j: { reviews: ReviewItem[] }) => setReviews(j.reviews))
      .catch(() => setReviews([]))
  }, [selectedApp?.appId])

  const switchTab = (next: WebTab) => {
    setTab(next)
    window.location.hash = next === 'home' ? '' : next
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div>
      <header className="web-nav">
        <div className="web-nav-inner">
          <div className="brand-lockup" onClick={() => switchTab('home')}>
            <span className="brand-mark">A</span>
            <span>OkayBase</span>
          </div>

          <nav className="nav-links">
            {(
              [
                ['home', '首页'],
                ['store', '应用市场'],
                ['compare', '特性对比'],
                ['docs', '开发者文档 & 上架'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                className={`nav-tab ${tab === k ? 'active' : ''}`}
                data-testid={`web-nav-${k}`}
                onClick={() => switchTab(k)}
              >
                {label}
              </button>
            ))}
          </nav>

          <button className="nav-account-btn" onClick={() => switchTab('account')}>
            <span>{session ? session.user.email : '登录 / 积分中心'}</span>
          </button>
        </div>
      </header>

      <main>
        {tab === 'home' && (
          <HomePage apps={apps} onNavigate={(t) => switchTab(t)} onSelectApp={setSelectedApp} />
        )}
        {tab === 'store' && <StorePage apps={apps} onSelectApp={setSelectedApp} />}
        {tab === 'compare' && <ComparePage onGoDocs={() => switchTab('docs')} />}
        {tab === 'docs' && (
          <DocsPage
            session={session}
            onPublished={refreshCatalog}
            onRequireLogin={() => switchTab('account')}
          />
        )}
        {tab === 'account' && <AccountPage session={session} onSessionChange={updateSession} />}
      </main>

      <footer className="web-footer">
        <div className="container" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <span>OkayBase — 统一 Server + Web + Desktop AI 客户端底座与混合应用市场</span>
          <span>支持 macOS Apple Silicon / Intel · Windows x64 · Web 跨端一致体验</span>
        </div>
      </footer>

      {selectedApp && (
        <div className="modal-backdrop" onClick={() => setSelectedApp(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', marginBottom: 20 }}>
              <AppIcon
                appId={selectedApp.appId}
                name={selectedApp.name}
                accentColor={selectedApp.accentColor}
                size={84}
              />
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 24 }}>{selectedApp.name}</h2>
                  <span className={selectedApp.listingType === 'okaybase' ? 'tag-native' : 'tag-ext'}>
                    {selectedApp.listingType === 'okaybase' ? 'OkayBase 原生' : '主流外部源'}
                  </span>
                </div>
                <p style={{ margin: '6px 0 14px', color: 'var(--text-secondary)', fontSize: 14 }}>
                  {selectedApp.tagline || selectedApp.description}
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <a href={`okaybase://app/${selectedApp.appId}`} className="btn-blue">
                    在 OkayBase 桌面端一键安装
                  </a>
                  {selectedApp.platforms?.macos?.url && (
                    <a
                      href={selectedApp.platforms.macos.url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-soft"
                    >
                      下载 macOS 版
                    </a>
                  )}
                  {selectedApp.platforms?.windows?.url && (
                    <a
                      href={selectedApp.platforms.windows.url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-soft"
                    >
                      下载 Windows 版
                    </a>
                  )}
                </div>
              </div>
              <button
                onClick={() => setSelectedApp(null)}
                style={{ border: 'none', background: '#f2f2f4', width: 30, height: 30, borderRadius: '50%', cursor: 'pointer', fontSize: 16 }}
              >
                ×
              </button>
            </div>

            {(selectedApp.screenshots?.length ?? 0) > 0 && (
              <div style={{ marginBottom: 20 }}>
                <img
                  src={resolveCloudAsset(selectedApp.screenshots![0]!)}
                  alt={selectedApp.name}
                  onClick={() => setLightbox(resolveCloudAsset(selectedApp.screenshots![0]!))}
                  style={{ width: '100%', borderRadius: 12, border: '1px solid var(--hairline)', cursor: 'zoom-in' }}
                />
              </div>
            )}

            <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text)' }}>{selectedApp.description}</p>

            {reviews.length > 0 && (
              <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--hairline)' }}>
                <strong style={{ fontSize: 15 }}>用户评价</strong>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginTop: 10 }}>
                  {reviews.map((r) => (
                    <div key={r.id} style={{ background: '#f5f5f7', padding: 12, borderRadius: 10 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{r.title}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '4px 0' }}>{r.body}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>{r.authorName} · {'★'.repeat(r.rating)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {lightbox && (
        <div
          className="modal-backdrop"
          style={{ background: 'rgba(0,0,0,0.85)', cursor: 'zoom-out' }}
          onClick={() => setLightbox(null)}
        >
          <img src={lightbox} alt="放大预览" style={{ maxWidth: '92vw', maxHeight: '88vh', borderRadius: 12 }} />
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<WebApp />)
