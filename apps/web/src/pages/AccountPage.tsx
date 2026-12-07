import React, { useEffect, useState } from 'react'
import { CLOUD_URL, type AuthSession } from '../types.js'

export function AccountPage({
  session,
  onSessionChange,
}: {
  session: AuthSession | null
  onSessionChange: (next: AuthSession | null) => void
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('dev@okaybase.ai')
  const [password, setPassword] = useState('password123')
  const [name, setName] = useState('OkayBase Developer')
  const [balance, setBalance] = useState<{ balance: number; reserved: number; available: number } | null>(null)
  const [ledger, setLedger] = useState<Array<{ id: string; delta: number; reason: string; createdAt: string }>>([])
  const [desktopAuthMsg, setDesktopAuthMsg] = useState<string | null>(null)
  const [errMsg, setErrMsg] = useState<string | null>(null)

  const loadBilling = async (token: string) => {
    const [bRes, lRes] = await Promise.all([
      fetch(`${CLOUD_URL}/api/billing/balance`, {
        headers: { authorization: `Bearer ${token}` },
      }),
      fetch(`${CLOUD_URL}/api/billing/ledger`, {
        headers: { authorization: `Bearer ${token}` },
      }),
    ])
    if (bRes.ok) {
      setBalance(await bRes.json())
    }
    if (lRes.ok) {
      const data = (await lRes.json()) as { ledger: typeof ledger }
      setLedger(data.ledger)
    }
  }

  useEffect(() => {
    if (session?.token) {
      void loadBilling(session.token)
    } else {
      setBalance(null)
      setLedger([])
    }
  }, [session?.token])

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrMsg(null)
    const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register'
    const resp = await fetch(`${CLOUD_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(
        mode === 'login' ? { email, password, deviceId: 'web-portal' } : { email, password, name },
      ),
    })
    if (!resp.ok) {
      setErrMsg(`请求失败：${await resp.text()}`)
      return
    }
    const json = (await resp.json()) as {
      accessToken: string
      user: { id: string; email: string; name: string; role?: string }
    }
    onSessionChange({ token: json.accessToken, user: json.user })
  }

  const handleTopup = async (credits: number) => {
    if (!session?.token) return
    const resp = await fetch(`${CLOUD_URL}/api/billing/topup`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ credits, reason: `web_pack_${credits}` }),
    })
    if (resp.ok) {
      await loadBilling(session.token)
    }
  }

  const issueDesktopAuthCode = async () => {
    if (!session?.token) return
    const resp = await fetch(`${CLOUD_URL}/api/desktop/authorize`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({
        redirect: 'http://127.0.0.1:49999/callback',
        state: 'web-rfc8252-handshake',
      }),
    })
    if (resp.ok) {
      const json = (await resp.json()) as { code: string }
      setDesktopAuthMsg(`已生成一次性 RFC 8252 桌面授权码：${json.code.slice(0, 18)}…（可在桌面客户端回跳换取会话）`)
    }
  }

  return (
    <div className="page-wrap">
      <div className="container" style={{ maxWidth: 880 }}>
        <h1 style={{ fontSize: 32, fontWeight: 700, margin: '0 0 8px' }}>账号与积分计费中心</h1>
        <p style={{ fontSize: 14.5, color: 'var(--text-secondary)', margin: '0 0 28px' }}>
          直接复用既有认证与支付体系（<code>/api/auth/*</code>、<code>/api/desktop/*</code> 与 <code>/api/billing/*</code>），账号与积分余额全平台实时互通。
        </p>

        {!session ? (
          <div style={{ maxWidth: 440, background: '#f5f5f7', padding: 26, borderRadius: 16 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
              <button
                className={`filter-chip ${mode === 'login' ? 'active' : ''}`}
                onClick={() => setMode('login')}
              >
                账号登录
              </button>
              <button
                className={`filter-chip ${mode === 'register' ? 'active' : ''}`}
                onClick={() => setMode('register')}
              >
                注册新开发者账号
              </button>
            </div>

            <form onSubmit={(e) => void submitAuth(e)}>
              {mode === 'register' && (
                <>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>显示名称</label>
                  <input className="field-input" value={name} onChange={(e) => setName(e.target.value)} />
                </>
              )}
              <label style={{ fontSize: 12, fontWeight: 600 }}>邮箱</label>
              <input className="field-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <label style={{ fontSize: 12, fontWeight: 600 }}>密码</label>
              <input className="field-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              {errMsg && <div style={{ color: '#d70015', fontSize: 12.5, marginBottom: 10 }}>{errMsg}</div>}
              <button type="submit" className="btn-blue" style={{ width: '100%', marginTop: 4 }}>
                {mode === 'login' ? '登录' : '注册并领取 200 初始积分'}
              </button>
            </form>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ background: '#f5f5f7', borderRadius: 16, padding: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
              <div>
                <div style={{ fontSize: 12, color: 'var(--text-tertiary)', fontWeight: 600 }}>当前已登录</div>
                <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
                  {session.user.name} <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-secondary)' }}>({session.user.email})</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn-soft" onClick={() => void issueDesktopAuthCode()}>
                  生成桌面授权码 (RFC 8252)
                </button>
                <button className="btn-soft" onClick={() => onSessionChange(null)}>
                  退出登录
                </button>
              </div>
            </div>

            {desktopAuthMsg && (
              <div style={{ padding: '12px 16px', borderRadius: 10, background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', fontSize: 13 }}>
                {desktopAuthMsg}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
              <div className="pillar-card">
                <div className="pillar-num">AVAILABLE CREDITS</div>
                <h3 style={{ fontSize: 30, margin: '4px 0' }}>{balance?.available ?? 0}</h3>
                <p>当前可用 AI 网关积分余额</p>
              </div>
              <div className="pillar-card">
                <div className="pillar-num">TOP-UP 500</div>
                <h3>体验充值包 (500 积分)</h3>
                <p style={{ marginBottom: 12 }}>对接既有 /api/billing/topup 与 Stripe Webhook 幂等入账</p>
                <button className="btn-blue" onClick={() => void handleTopup(500)}>
                  立即充值 +500
                </button>
              </div>
              <div className="pillar-card">
                <div className="pillar-num">TOP-UP 2000</div>
                <h3>专业开发包 (2000 积分)</h3>
                <p style={{ marginBottom: 12 }}>适用于团队高频流式模型调用与端云同步应用</p>
                <button className="btn-blue" onClick={() => void handleTopup(2000)}>
                  立即充值 +2000
                </button>
              </div>
            </div>

            <div className="pillar-card">
              <h3 style={{ marginBottom: 14 }}>近期积分变动与 AI 扣费账本</h3>
              <table className="compare-table" style={{ fontSize: 13 }}>
                <thead>
                  <tr>
                    <th>原因 / 调用模型</th>
                    <th>变动积分</th>
                    <th>时间</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.slice(0, 12).map((row) => (
                    <tr key={row.id}>
                      <td>{row.reason}</td>
                      <td style={{ fontWeight: 700, color: row.delta >= 0 ? '#16a34a' : '#d70015' }}>
                        {row.delta >= 0 ? `+${row.delta}` : row.delta}
                      </td>
                      <td>{new Date(row.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                  {ledger.length === 0 && (
                    <tr>
                      <td colSpan={3}>暂无流水记录</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
