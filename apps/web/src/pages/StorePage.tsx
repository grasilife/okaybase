import React, { useMemo, useState } from 'react'
import { AppIcon } from '../BrandIcons.js'
import { resolveCloudAsset, type WebCatalogApp } from '../types.js'

const CATS = [
  ['all', '全部'],
  ['agents', 'AI Agent'],
  ['develop', '开发'],
  ['create', '创作'],
  ['utilities', '效率'],
] as const

export function StorePage({
  apps,
  onSelectApp,
}: {
  apps: WebCatalogApp[]
  onSelectApp: (app: WebCatalogApp) => void
}) {
  const [cat, setCat] = useState<string>('all')
  const [source, setSource] = useState<'all' | 'okaybase' | 'external'>('all')
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return apps.filter((a) => {
      if (cat !== 'all' && a.category !== cat) return false
      if (source !== 'all' && a.listingType !== source) return false
      if (!q) return true
      return (
        a.name.toLowerCase().includes(q) ||
        (a.author ?? '').toLowerCase().includes(q) ||
        (a.tagline ?? '').toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
      )
    })
  }, [apps, cat, source, query])

  return (
    <div className="page-wrap">
      <div className="container">
        <h1 style={{ fontSize: 34, fontWeight: 700, margin: '0 0 8px' }}>网页版应用市场</h1>
        <p style={{ fontSize: 15, color: 'var(--text-secondary)', margin: '0 0 26px' }}>
          共收录 {apps.length} 款精选应用——支持唤起 OkayBase 桌面端一键安装，或直接下载 macOS / Windows 安装包。
        </p>

        <div className="store-toolbar">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="filter-group">
              {CATS.map(([k, label]) => (
                <button
                  key={k}
                  className={`filter-chip ${cat === k ? 'active' : ''}`}
                  onClick={() => setCat(k)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="filter-group">
              {(
                [
                  ['all', '全部来源'],
                  ['okaybase', 'OkayBase 原生架构'],
                  ['external', '主流外部软件'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  className={`filter-chip ${source === k ? 'active' : ''}`}
                  onClick={() => setSource(k)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <input
            className="search-box"
            placeholder="搜索 Claude、Codex、Cursor…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="web-app-grid">
          {filtered.map((app) => (
            <div key={app.appId} className="web-app-card" onClick={() => onSelectApp(app)}>
              <div className="web-app-top">
                <AppIcon appId={app.appId} name={app.name} accentColor={app.accentColor} size={52} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {app.name}
                    </strong>
                    <span className={app.listingType === 'okaybase' ? 'tag-native' : 'tag-ext'}>
                      {app.listingType === 'okaybase' ? '原生' : '外部源'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 2 }}>
                    {app.author ?? 'OkayBase'} · {app.ratingAvg?.toFixed(1) ?? '4.9'} ★
                  </div>
                </div>
              </div>

              {app.screenshots?.[0] && (
                <img
                  src={resolveCloudAsset(app.screenshots[0])}
                  alt={app.name}
                  style={{
                    width: '100%',
                    aspectRatio: '16 / 10',
                    objectFit: 'contain',
                    background: '#f8fafc',
                    borderRadius: 9,
                    border: '1px solid var(--hairline)',
                  }}
                />
              )}

              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, flex: 1 }}>
                {app.tagline || app.description}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                  {app.listingType === 'okaybase'
                    ? 'Mac / Win / Web'
                    : [app.platforms?.macos ? 'macOS' : '', app.platforms?.windows ? 'Windows' : '']
                        .filter(Boolean)
                        .join(' · ')}
                </span>
                <button className="pill-mini">获取</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
