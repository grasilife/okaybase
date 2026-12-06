import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'

interface ShellBridge {
  call: (method: string, params?: Record<string, unknown>) => Promise<unknown>
  launchApp: (appId: string) => Promise<void>
  pickDirectory: () => Promise<string | null>
  getConfig: () => Promise<{ rootDir: string; cloudUrl: string; user?: { id: string; email: string } }>
  setAuthSession: (data: { token: string; user: { id: string; email: string; name?: string } }) => Promise<void>
}

declare global {
  interface Window {
    okayHostShell: ShellBridge
  }
}

type Tab = 'apps' | 'account' | 'runtimes' | 'permissions'

function HostConsole() {
  const [tab, setTab] = useState<Tab>('apps')
  const [installed, setInstalled] = useState<Array<{
    appId: string
    currentVersion: string
    history: string[]
    trust: string
    manifest: { name: string; description: string; permissions: string[] }
  }>>([])
  const [catalog, setCatalog] = useState<Array<{
    appId: string
    name: string
    description: string
    latestVersion: string
    trust: string
  }>>([])
  const [localPkgDir, setLocalPkgDir] = useState('')
  const [cloudUrl, setCloudUrl] = useState('http://127.0.0.1:4100')
  const [email, setEmail] = useState('dev@okaybase.ai')
  const [password, setPassword] = useState('password123')
  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null)
  const [byokKey, setByokKey] = useState('')
  const [aiState, setAiState] = useState<{
    hasPlatformToken: boolean
    hasByokOpenAi: boolean
    budget: { maxCreditsPerTask: number; maxCreditsPerDay: number }
    spendToday: number
  } | null>(null)
  const [storageStats, setStorageStats] = useState<{
    cas: { blobCount: number; totalBytes: number }
    toolchains: { runtimesBytes: number; venvsBytes: number; uvCacheBytes: number }
    runtimes: Array<{ tool: string; version: string; resolvedPath: string | null }>
  } | null>(null)
  const [grants, setGrants] = useState<Record<string, { permissions: string[]; workspaces: string[] }>>({})
  const [auditLogs, setAuditLogs] = useState<Array<{
    ts: string
    appId: string
    action: string
    ok: boolean
    durationMs: number
  }>>([])
  const [status, setStatus] = useState('')

  const refreshAll = async () => {
    const [cfg, appsList, grantsMap, logs, stats, ai] = await Promise.all([
      window.okayHostShell.getConfig(),
      window.okayHostShell.call('packages.listInstalled') as Promise<typeof installed>,
      window.okayHostShell.call('permissions.listAll') as Promise<typeof grants>,
      window.okayHostShell.call('audit.query', { limit: 30 }) as Promise<typeof auditLogs>,
      window.okayHostShell.call('cas.stats') as Promise<typeof storageStats>,
      window.okayHostShell.call('ai.getState') as Promise<typeof aiState>,
    ])
    setCloudUrl(cfg.cloudUrl)
    if (cfg.user) setAuthUser(cfg.user)
    setInstalled(appsList)
    setGrants(grantsMap)
    setAuditLogs(logs)
    setStorageStats(stats)
    setAiState(ai)

    try {
      const catRes = await fetch(`${cfg.cloudUrl}/api/registry/catalog`)
      if (catRes.ok) {
        const j = (await catRes.json()) as { apps: typeof catalog }
        setCatalog(j.apps)
      }
    } catch {
      // Offline mode is supported
    }
  }

  useEffect(() => {
    void refreshAll()
  }, [])

  const installLocal = async () => {
    const dir = localPkgDir || (await window.okayHostShell.pickDirectory())
    if (!dir) return
    setLocalPkgDir(dir)
    await window.okayHostShell.call('packages.installFromLocalDir', { pkgDir: dir })
    setStatus(`Installed local package from ${dir}`)
    await refreshAll()
  }

  const installFromStore = async (appId: string) => {
    const res = (await window.okayHostShell.call('packages.installFromRegistry', {
      appId,
      cloudUrl,
    })) as { version: string; downloadedBlobs: number; reusedBlobs: number }
    setStatus(
      `Installed ${appId}@${res.version} (downloaded ${res.downloadedBlobs} blobs, reused ${res.reusedBlobs})`,
    )
    await refreshAll()
  }

  const signIn = async () => {
    const resp = await fetch(`${cloudUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, deviceId: 'desktop-host' }),
    })
    if (!resp.ok) {
      setStatus(`Login failed: ${await resp.text()}`)
      return
    }
    const json = (await resp.json()) as {
      accessToken: string
      user: { id: string; email: string; name?: string }
    }
    await window.okayHostShell.setAuthSession({ token: json.accessToken, user: json.user })
    setAuthUser(json.user)
    setStatus(`Signed in as ${json.user.email}`)
    await refreshAll()
  }

  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif', padding: 24, maxWidth: 1080, margin: '0 auto', color: '#0f172a' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: 14, marginBottom: 18 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>OkayBase Host</h1>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            Unified Local AI Runtime · Electron + utilityProcess + CAS + PGlite
          </div>
        </div>
        <nav style={{ display: 'flex', gap: 8 }}>
          {(['apps', 'account', 'runtimes', 'permissions'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: tab === t ? '#0f172a' : '#fff',
                color: tab === t ? '#fff' : '#0f172a',
                cursor: 'pointer',
              }}
            >
              {t.toUpperCase()}
            </button>
          ))}
        </nav>
      </header>

      {status && (
        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', padding: 10, borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
          {status}
        </div>
      )}

      {tab === 'apps' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <section style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
            <h2 style={{ marginTop: 0, fontSize: 16 }}>Installed Apps ({installed.length})</h2>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                placeholder="Path to dist-okpkg directory..."
                value={localPkgDir}
                onChange={(e) => setLocalPkgDir(e.target.value)}
                style={{ flex: 1, padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
              <button onClick={installLocal}>Install Local .okpkg</button>
            </div>
            {installed.map((app) => (
              <div key={app.appId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderTop: '1px solid #f1f5f9' }}>
                <div>
                  <strong>{app.manifest.name}</strong>{' '}
                  <span style={{ fontSize: 12, color: '#64748b' }}>
                    ({app.appId}@{app.currentVersion} · {app.trust})
                  </span>
                  <div style={{ fontSize: 12, color: '#475569' }}>
                    Permissions: {app.manifest.permissions.join(', ') || 'none'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={() => window.okayHostShell.launchApp(app.appId)}>Launch</button>
                  <button
                    onClick={async () => {
                      const dir = await window.okayHostShell.pickDirectory()
                      if (dir) {
                        await window.okayHostShell.call('permissions.grantWorkspace', {
                          appId: app.appId,
                          dirPath: dir,
                        })
                        await refreshAll()
                      }
                    }}
                  >
                    Grant Folder
                  </button>
                  {app.history.length > 1 && (
                    <button
                      onClick={async () => {
                        await window.okayHostShell.call('packages.rollback', { appId: app.appId })
                        await refreshAll()
                      }}
                    >
                      Rollback
                    </button>
                  )}
                </div>
              </div>
            ))}
          </section>

          <section style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
            <h2 style={{ marginTop: 0, fontSize: 16 }}>Cloud Store Catalog ({catalog.length})</h2>
            {catalog.map((item) => (
              <div key={item.appId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderTop: '1px solid #f1f5f9' }}>
                <div>
                  <strong>{item.name}</strong> v{item.latestVersion} ({item.trust})
                  <div style={{ fontSize: 12, color: '#64748b' }}>{item.description}</div>
                </div>
                <button onClick={() => installFromStore(item.appId)}>Install / OTA Update</button>
              </div>
            ))}
          </section>
        </div>
      )}

      {tab === 'account' && (
        <section style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
          <h2 style={{ marginTop: 0, fontSize: 16 }}>Account, AI Gateway & BYOK</h2>
          <p>Signed in: {authUser ? authUser.email : 'No'}</p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" />
            <button onClick={signIn}>Sign In to Cloud</button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input
              type="password"
              value={byokKey}
              onChange={(e) => setByokKey(e.target.value)}
              placeholder="OpenAI BYOK Key (stored via safeStorage)"
              style={{ flex: 1, padding: 8 }}
            />
            <button
              onClick={async () => {
                await window.okayHostShell.call('ai.setByokKey', { provider: 'openai', apiKey: byokKey })
                setByokKey('')
                await refreshAll()
              }}
            >
              Save BYOK Key
            </button>
          </div>
          {aiState && (
            <pre style={{ background: '#f8fafc', padding: 12, borderRadius: 6, fontSize: 12 }}>
              {JSON.stringify(aiState, null, 2)}
            </pre>
          )}
        </section>
      )}

      {tab === 'runtimes' && (
        <section style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ marginTop: 0, fontSize: 16 }}>Managed Runtimes & CAS Storage</h2>
            <button
              onClick={async () => {
                const res = await window.okayHostShell.call('cas.gc')
                setStatus(`GC completed: ${JSON.stringify(res)}`)
                await refreshAll()
              }}
            >
              Run Storage GC
            </button>
          </div>
          {storageStats && (
            <pre style={{ background: '#f8fafc', padding: 12, borderRadius: 6, fontSize: 12 }}>
              {JSON.stringify(storageStats, null, 2)}
            </pre>
          )}
        </section>
      )}

      {tab === 'permissions' && (
        <section style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
          <h2 style={{ marginTop: 0, fontSize: 16 }}>Permissions & Audit Log</h2>
          <pre style={{ background: '#f8fafc', padding: 12, borderRadius: 6, fontSize: 12 }}>
            {JSON.stringify({ grants, recentAudit: auditLogs }, null, 2)}
          </pre>
        </section>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<HostConsole />)
