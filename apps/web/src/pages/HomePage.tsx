import React from 'react'
import { AppIcon } from '../BrandIcons.js'
import { resolveCloudAsset, type WebCatalogApp } from '../types.js'

export function HomePage({
  apps,
  onNavigate,
  onSelectApp,
}: {
  apps: WebCatalogApp[]
  onNavigate: (tab: 'store' | 'compare' | 'docs' | 'account') => void
  onSelectApp: (app: WebCatalogApp) => void
}) {
  const featured = apps.slice(0, 6)
  const mediaStudio = apps.find((a) => a.appId === 'media-ai-studio')

  return (
    <div>
      <section className="hero-section">
        <div className="container">
          <div className="hero-badge">OkayBase 1.0 · 支持原生 AI 应用与 20+ 主流外部 Agent 混合分发</div>
          <h1 className="hero-h1">
            一份代码开发三端运行，
            <br />
            也是你电脑里的全能 AI 应用商店。
          </h1>
          <p className="hero-p">
            开发者用 TypeScript 写一次业务逻辑，即可同时发布 Web 端、macOS 原生独立 .app 与 Windows
            客户端；用户更可一站搜索并直接安装 Claude、Codex、Cursor、Ollama 等主流桌面 AI 软件。
          </p>

          <div className="hero-cta-row">
            <a href="okaybase://open/store" className="btn-blue">
              打开 macOS 版 App Store 客户端
            </a>
            <button className="btn-soft" onClick={() => onNavigate('store')}>
              浏览全部 {apps.length || 22} 款应用
            </button>
            <button className="btn-soft" onClick={() => onNavigate('docs')}>
              开发者文档与上架
            </button>
          </div>

          <div className="hero-showcase">
            <div className="showcase-bar">
              <span className="dot" style={{ background: '#FF5F57' }} />
              <span className="dot" style={{ background: '#FEBC2E' }} />
              <span className="dot" style={{ background: '#28C840' }} />
              <span style={{ marginLeft: 10, fontSize: 12, fontWeight: 600, color: '#6E6E73' }}>
                OkayBase App Store — macOS 原生应用市场 + 真本机 .app 安装
              </span>
            </div>
            <div className="showcase-body">
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#007AFF', marginBottom: 6 }}>
                  FLAGSHIP NATIVE APP
                </div>
                <h2 style={{ margin: '0 0 10px', fontSize: 24 }}>
                  点击「获取」，真实安装进 ~/Applications
                </h2>
                <p style={{ margin: '0 0 18px', fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                  不是浏览器套壳标签页：每个原生应用均自动封装独立图标、Info.plist、本地签名与共享
                  FFmpeg / uv Python 运行时，安装后在访达与启动台独立运行。外部应用同样支持直链解压安装。
                </p>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button className="btn-blue" onClick={() => onNavigate('compare')}>
                    查看技术对比
                  </button>
                  <button className="btn-soft" onClick={() => onNavigate('account')}>
                    账号登录与积分充值
                  </button>
                </div>
              </div>
              <div>
                <img
                  src={resolveCloudAsset(
                    mediaStudio?.screenshots?.[0] ?? '/api/assets/screenshots/media-ai-studio-1.png',
                  )}
                  alt="Media AI Studio 真实桌面运行截图"
                  style={{
                    width: '100%',
                    borderRadius: 12,
                    border: '1px solid var(--hairline)',
                    boxShadow: '0 10px 28px rgba(0,0,0,0.1)',
                    display: 'block',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="pillars-section">
        <div className="container">
          <h2 className="section-title-center">为什么选择 OkayBase 基座</h2>
          <p className="section-sub-center">解决跨平台编译难、安装包臃肿与 AI 生态碎片化三大痛点</p>
          <div className="pillars-grid">
            <div className="pillar-card">
              <div className="pillar-num">01 / ONE CODEBASE</div>
              <h3>一次编写，Mac & Win 通用</h3>
              <p>开发者只需写标准 TypeScript + React，无需折腾多机编译，基座负责双端窗口、菜单与签名封装。</p>
            </div>
            <div className="pillar-card">
              <div className="pillar-num">02 / SHARED RUNTIMES</div>
              <h3>FFmpeg & Python 免配共享</h3>
              <p>所有应用共用基座 CAS 缓存、托管 FFmpeg 与隔离 uv Python 虚拟环境，包体积低至 KB 级。</p>
            </div>
            <div className="pillar-card">
              <div className="pillar-num">03 / HYBRID STORE</div>
              <h3>原生 + 老牌 Agent 双轨生态</h3>
              <p>不仅托管自研原生应用，更收录 Claude、Codex、Cursor、Ollama 等主流 AI 软件，支持一键装机。</p>
            </div>
            <div className="pillar-card">
              <div className="pillar-num">04 / AUTH & BILLING</div>
              <h3>登录、同步与计费全内建</h3>
              <p>开箱即用的平台登录、RFC 8252 桌面回跳授权、AI 信用额度账本与 PGlite 跨端实时同步。</p>
            </div>
          </div>
        </div>
      </section>

      <section className="page-wrap">
        <div className="container">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 22 }}>
            <div>
              <h2 style={{ margin: '0 0 6px', fontSize: 26 }}>精选应用与主流 AI Agent</h2>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
                涵盖原生自研工具与主流外部软件，支持在商店一键安装至本机
              </p>
            </div>
            <button className="btn-soft" onClick={() => onNavigate('store')}>
              进入应用市场 →
            </button>
          </div>

          <div className="web-app-grid">
            {featured.map((app) => (
              <div key={app.appId} className="web-app-card" onClick={() => onSelectApp(app)}>
                <div className="web-app-top">
                  <AppIcon appId={app.appId} name={app.name} accentColor={app.accentColor} size={52} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: 15 }}>{app.name}</strong>
                      <span className={app.listingType === 'okaybase' ? 'tag-native' : 'tag-ext'}>
                        {app.listingType === 'okaybase' ? '原生' : '外部官方'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 2 }}>
                      {app.author ?? 'OkayBase'} · {app.ratingAvg?.toFixed(1) ?? '4.9'} ★
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5, flex: 1 }}>
                  {app.tagline || app.description}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                    v{app.latestVersion}
                  </span>
                  <span className="pill-mini">查看详情</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
