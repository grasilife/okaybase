import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createSyncClient,
  getHostBridge,
  isDesktopHost,
  openInDesktop,
} from '@okaybase/sdk'
import { runPythonCell } from './local/runner.js'

const PRESETS = [
  {
    title: '1. 隔离环境体检',
    code: `import os, platform, sys
print("Python:", sys.version.split()[0])
print("隔离 Venv:", sys.prefix)
print("系统架构:", platform.system(), platform.machine())
print("当前工作区:", os.getcwd())`,
  },
  {
    title: '2. 生成本地 CSV 数据报表',
    code: `import csv, json, os
rows = [
    ["模块", "延迟ms", "状态"],
    ["CAS 缓存", 4, "正常"],
    ["FFmpeg 引擎", 38, "正常"],
    ["PGlite 同步", 12, "正常"],
]
with open("report.csv", "w", newline="", encoding="utf-8") as f:
    csv.writer(f).writerows(rows)
print(json.dumps({"saved": os.path.abspath("report.csv"), "rows": len(rows) - 1}, ensure_ascii=False, indent=2))`,
  },
  {
    title: '3. 扫描工作区文件大小',
    code: `import os
items = []
for name in sorted(os.listdir(".")):
    p = os.path.join(".", name)
    if os.path.isfile(p):
        items.append((name, os.path.getsize(p)))
print(f"共 {len(items)} 个文件:")
for name, size in items:
    print(f"  - {name}: {size} bytes")`,
  },
]

function App() {
  const desktop = isDesktopHost()
  const bridge = getHostBridge()
  const [code, setCode] = useState(PRESETS[0]!.code)
  const [output, setOutput] = useState('')
  const [errOut, setErrOut] = useState('')
  const [meta, setMeta] = useState('')
  const [aiExplain, setAiExplain] = useState('')
  const [snippets, setSnippets] = useState<Array<{ recordId: string; data: Record<string, unknown> }>>([])

  const syncClient = React.useMemo(
    () =>
      createSyncClient({
        appId: 'py-agent-studio',
        cloudUrl: 'http://127.0.0.1:4100',
        getToken: () => localStorage.getItem('okaybase_token'),
      }),
    [],
  )

  useEffect(() => {
    void syncClient.list('snippets').then(setSnippets).catch(() => {})
  }, [])

  const runCode = async () => {
    setOutput('')
    setErrOut('')
    setMeta('运行中...')
    try {
      const res = await runPythonCell({ code })
      setOutput(res.stdout || '(无标准输出)')
      setErrOut(res.stderr)
      setMeta(`退出码 ${res.exitCode} · 耗时 ${res.durationMs} ms`)
    } catch (err) {
      setErrOut(err instanceof Error ? err.message : String(err))
      setMeta('执行失败')
    }
  }

  const explainWithAi = async () => {
    setAiExplain('')
    if (!desktop || !bridge?.aiChatStream) {
      setAiExplain('请在 OkayBase 桌面端登录后使用 AI 代码解释。')
      return
    }
    await bridge.aiChatStream(
      {
        model: 'okay/demo-llm',
        messages: [
          {
            role: 'user',
            content: `请用中文简明解释这段 Python 代码的用途：\n${code.slice(0, 300)}`,
          },
        ],
        stream: true,
        maxTokens: 256,
        temperature: 0.5,
      },
      (chunk) => {
        if (chunk.deltaText) setAiExplain((prev) => prev + chunk.deltaText)
      },
    )
  }

  const saveSnippet = async () => {
    await syncClient.upsert('snippets', `snip-${Date.now()}`, {
      title: `脚本 ${new Date().toLocaleTimeString()}`,
      code,
    })
    setSnippets(await syncClient.list('snippets'))
  }

  return (
    <div style={{ display: 'flex', height: '100vh', fontFamily: '-apple-system, BlinkMacSystemFont, Inter, sans-serif', background: '#f5f5f7', color: '#1d1d1f' }}>
      <aside style={{ width: 240, background: '#fff', borderRight: '1px solid rgba(0,0,0,0.08)', padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>PyAgent Studio</h2>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
            {desktop ? '🟣 隔离 uv Python 运行时' : '🌐 Web 模式'}
          </div>
        </div>

        <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginTop: 8 }}>开箱示例</div>
        {PRESETS.map((p) => (
          <button
            key={p.title}
            onClick={() => setCode(p.code)}
            style={{ textAlign: 'left', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(0,0,0,0.08)', background: '#f8fafc', cursor: 'pointer', fontSize: 12.5, fontWeight: 600 }}
          >
            {p.title}
          </button>
        ))}

        <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginTop: 10 }}>
          已保存片段 ({snippets.length})
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {snippets.map((s) => (
            <button
              key={s.recordId}
              onClick={() => setCode(String(s.data.code ?? ''))}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 8px', marginBottom: 4, borderRadius: 6, border: 'none', background: '#f3e8ff', color: '#6b21a8', cursor: 'pointer', fontSize: 12 }}
            >
              {String(s.data.title ?? s.recordId)}
            </button>
          ))}
        </div>
      </aside>

      <main style={{ flex: 1, padding: 24, overflowY: 'auto' }}>
        {!desktop && (
          <div style={{ background: '#fffbeb', border: '1px solid #fde68a', padding: 12, borderRadius: 10, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13 }}>浏览器不具备本地 Python 执行权限，请用桌面端运行。</span>
            <button onClick={() => openInDesktop('py-agent-studio')}>在桌面端打开</button>
          </div>
        )}

        <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid rgba(0,0,0,0.08)', marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <strong>Python 代码单元</strong>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => void saveSnippet()} style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>
                同步保存
              </button>
              <button onClick={() => void explainWithAi()} style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#f3e8ff', color: '#6b21a8', fontWeight: 600, cursor: 'pointer' }}>
                AI 解释代码
              </button>
              <button onClick={() => void runCode()} style={{ padding: '7px 16px', borderRadius: 8, border: 'none', background: '#7c3aed', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                ▶ 运行代码
              </button>
            </div>
          </div>

          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            rows={10}
            style={{ width: '100%', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13, padding: 12, borderRadius: 10, border: 'none', background: '#0f172a', color: '#e2e8f0', lineHeight: 1.5 }}
          />
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid rgba(0,0,0,0.08)', marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <strong>运行输出</strong>
            <span style={{ fontSize: 12, color: '#64748b' }}>{meta}</span>
          </div>
          <pre style={{ margin: 0, background: '#f8fafc', padding: 12, borderRadius: 8, fontSize: 12.5, overflowX: 'auto' }}>
            {output || '点击右上角「运行代码」查看真实 Python 输出...'}
          </pre>
          {errOut && (
            <pre style={{ margin: '10px 0 0', background: '#fef2f2', color: '#b91c1c', padding: 12, borderRadius: 8, fontSize: 12 }}>
              {errOut}
            </pre>
          )}
        </div>

        {aiExplain && (
          <div style={{ background: '#fff', borderRadius: 14, padding: 18, border: '1px solid rgba(0,0,0,0.08)' }}>
            <strong>AI 助手解释</strong>
            <p style={{ margin: '8px 0 0', fontSize: 13.5, lineHeight: 1.55 }}>{aiExplain}</p>
          </div>
        )}
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
