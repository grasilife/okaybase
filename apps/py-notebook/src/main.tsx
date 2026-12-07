import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createSyncClient,
  getHostBridge,
  isDesktopHost,
  openInDesktop,
} from '@okaybase/sdk'
import { runPythonCell } from './local/runner.js'
import './styles.css'

const PRESETS = [
  {
    id: 'chart',
    title: '数据可视化图表',
    code: `# 生成并预览可缩放矢量柱状图 (sales_chart.svg)
months = ["1月", "2月", "3月", "4月", "5月", "6月"]
values = [42, 68, 84, 76, 95, 118]
colors = ["#60A5FA", "#818CF8", "#6366F1", "#8B5CF6", "#A855F7", "#007AFF"]

bars = []
max_val = max(values)
for i, (m, v, col) in enumerate(zip(months, values, colors)):
    x = 46 + i * 68
    h = int((v / max_val) * 120)
    y = 158 - h
    bars.append(f'<rect x="{x}" y="{y}" width="38" height="{h}" rx="6" fill="{col}" />')
    bars.append(f'<text x="{x+19}" y="{y-8}" text-anchor="middle" font-size="11" font-weight="600" fill="#1D1D1F">{v}</text>')
    bars.append(f'<text x="{x+19}" y="178" text-anchor="middle" font-size="11" fill="#6E6E73">{m}</text>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="480" height="205" viewBox="0 0 480 205">
  <rect width="480" height="205" rx="12" fill="#FFFFFF"/>
  <text x="24" y="28" font-size="14" font-weight="700" fill="#1D1D1F">上半年活跃增长趋势 (K)</text>
  <line x1="24" y1="158" x2="456" y2="158" stroke="#E5E5EA" stroke-width="1"/>
  {"".join(bars)}
</svg>'''

with open("sales_chart.svg", "w", encoding="utf-8") as f:
    f.write(svg)

print(f"峰值月份: {months[values.index(max_val)]} ({max_val}K)")
print(f"均值: {sum(values)/len(values):.1f}K · 总计: {sum(values)}K")
print("已生成图表文件: sales_chart.svg")`,
  },
  {
    id: 'json',
    title: '文本与数据整理',
    code: `import json, statistics

records = [
    {"name": "音频转码", "latency_ms": 142, "ok": True},
    {"name": "图表生成", "latency_ms": 88, "ok": True},
    {"name": "批量导出", "latency_ms": 215, "ok": True},
]

latencies = [r["latency_ms"] for r in records]
summary = {
    "tasks": len(records),
    "avg_ms": round(statistics.mean(latencies), 1),
    "p95_ms": max(latencies),
    "all_ok": all(r["ok"] for r in records),
}
print(json.dumps(summary, ensure_ascii=False, indent=2))`,
  },
  {
    id: 'files',
    title: '工作区文件统计',
    code: `import os

items = []
for name in sorted(os.listdir(".")):
    p = os.path.join(".", name)
    if os.path.isfile(p):
        items.append((name, os.path.getsize(p)))

print(f"当前工作区共 {len(items)} 个文件:")
for name, size in items:
    print(f"  {name:<28} {size:>8} bytes")`,
  },
]

function App() {
  const desktop = isDesktopHost()
  const bridge = getHostBridge()

  const [activePreset, setActivePreset] = useState(PRESETS[0]!.id)
  const [code, setCode] = useState(PRESETS[0]!.code)
  const [output, setOutput] = useState('')
  const [errOut, setErrOut] = useState('')
  const [meta, setMeta] = useState('')
  const [running, setRunning] = useState(false)
  const [artifacts, setArtifacts] = useState<
    Array<{ fileName: string; mediaUrl: string; sizeBytes: number }>
  >([])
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

  const loadSnippets = async () => {
    const rows = await syncClient.list('snippets').catch(() => [])
    setSnippets(rows)
  }

  useEffect(() => {
    void loadSnippets()
  }, [])

  const runCode = async () => {
    if (!desktop || running) return
    setRunning(true)
    setOutput('')
    setErrOut('')
    setMeta('运行中…')
    try {
      const res = await runPythonCell({ code })
      setOutput(res.stdout || '(无标准输出)')
      setErrOut(res.stderr)
      setArtifacts(res.artifacts ?? [])
      setMeta(`耗时 ${res.durationMs} ms · 退出码 ${res.exitCode}`)
    } catch (err) {
      setErrOut(err instanceof Error ? err.message : String(err))
      setMeta('运行失败')
    } finally {
      setRunning(false)
    }
  }

  const saveSnippet = async () => {
    const firstLine = code
      .split('\n')[0]
      ?.replace(/^#\s*/, '')
      .trim()
      .slice(0, 18)
    await syncClient.upsert('snippets', `snip-${Date.now()}`, {
      title: firstLine || `脚本 ${new Date().toLocaleTimeString()}`,
      code,
    })
    await loadSnippets()
  }

  const removeSnippet = async (recordId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    await syncClient.remove('snippets', recordId)
    await loadSnippets()
  }

  return (
    <div className="py-shell">
      <aside className="py-sidebar">
        <div className="traffic-drag" />

        <div className="side-group-label">脚本模板</div>
        {PRESETS.map((p) => (
          <button
            key={p.id}
            className={`preset-btn ${activePreset === p.id ? 'active' : ''}`}
            onClick={() => {
              setActivePreset(p.id)
              setCode(p.code)
            }}
          >
            {p.title}
          </button>
        ))}

        <div className="side-group-label" style={{ marginTop: 12 }}>
          已保存脚本 ({snippets.length})
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {snippets.map((s) => (
            <div
              key={s.recordId}
              className="saved-item"
              onClick={() => {
                setActivePreset('')
                setCode(String(s.data.code ?? ''))
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {String(s.data.title ?? s.recordId)}
              </span>
              <button
                className="saved-del"
                title="删除"
                onClick={(e) => void removeSnippet(s.recordId, e)}
              >
                ×
              </button>
            </div>
          ))}
          {snippets.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--text-tertiary)', padding: '2px 8px' }}>
              点击右上角「保存」收纳常用代码
            </div>
          )}
        </div>
      </aside>

      <main className="py-main">
        <header className="py-topbar">
          <span className="py-topbar-title">PyAgent Studio</span>
          <div className="py-topbar-actions">
            {!desktop && (
              <button className="btn-soft" onClick={() => openInDesktop('py-agent-studio')}>
                在桌面端打开
              </button>
            )}
            <button className="btn-soft" onClick={() => void saveSnippet()}>
              保存脚本
            </button>
            <button
              className="btn-blue"
              data-testid="btn-run-py"
              disabled={!desktop || running}
              onClick={() => void runCode()}
            >
              {running ? '运行中…' : '运行 ⌘↵'}
            </button>
          </div>
        </header>

        <div className="py-workspace">
          <div className="code-card">
            <div className="code-header">
              <span>Python 3 编辑器</span>
              <span>按 ⌘ + Return 立即运行</span>
            </div>
            <textarea
              className="code-editor"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault()
                  void runCode()
                }
              }}
              spellCheck={false}
            />
          </div>

          <div className="output-grid">
            <div className="out-card">
              <div className="out-head">
                <span>运行输出</span>
                <span className="out-meta">{meta}</span>
              </div>
              <pre className="out-pre">
                {output || '点击右上角「运行」查看真实 Python 执行结果。'}
              </pre>
              {errOut && <pre className="err-pre">{errOut}</pre>}
            </div>

            {artifacts.length > 0 && (
              <div className="out-card">
                <div className="out-head">
                  <span>生成图表预览</span>
                  {bridge?.revealInFinder && (
                    <button
                      className="btn-soft"
                      style={{ height: 24, fontSize: 11.5, padding: '0 9px' }}
                      onClick={() => void bridge.revealInFinder!(artifacts[0]!.fileName)}
                    >
                      在访达中显示
                    </button>
                  )}
                </div>
                <div className="artifact-box">
                  {artifacts.map((art) => (
                    <img
                      key={art.fileName}
                      className="artifact-img"
                      src={art.mediaUrl}
                      alt={art.fileName}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
