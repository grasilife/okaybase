import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createSyncClient,
  getHostBridge,
  isDesktopHost,
  openInDesktop,
} from '@okaybase/sdk'
import { analyzeWithPython, generateAndProbeSample, smokeEcho } from './local/media.js'
import './styles.css'

const CLOUD_URL = 'http://127.0.0.1:4100'

function App() {
  const desktop = isDesktopHost()
  const bridge = getHostBridge()

  const [projects, setProjects] = useState<Array<{ recordId: string; data: Record<string, unknown> }>>([])
  const [newTitle, setNewTitle] = useState('新品发布会 4K 混音工程')
  const [frequency, setFrequency] = useState(440)
  const [audioResult, setAudioResult] = useState<{
    fileName: string
    mediaUrl: string
    sizeBytes: number
  } | null>(null)
  const [pyResult, setPyResult] = useState<{
    pythonPrefix: string
    wordCount: number
    charCount: number
    workspaceFiles: string[]
  } | null>(null)
  const [prompt, setPrompt] = useState('帮我规划一段 30 秒产品演示视频的音画节奏建议。')
  const [aiReply, setAiReply] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [status, setStatus] = useState('')

  const syncClient = React.useMemo(
    () =>
      createSyncClient({
        appId: 'media-ai-studio',
        cloudUrl: CLOUD_URL,
        getToken: () => localStorage.getItem('okaybase_token'),
      }),
    [],
  )

  const refreshProjects = async () => {
    const rows = await syncClient.list('projects')
    setProjects(rows)
  }

  useEffect(() => {
    void refreshProjects().catch(() => {})
  }, [])

  const addProject = async () => {
    if (!newTitle.trim()) return
    const id = `proj-${Date.now()}`
    await syncClient.upsert('projects', id, {
      title: newTitle.trim(),
      createdFrom: desktop ? 'desktop' : 'web',
    })
    setNewTitle('')
    await refreshProjects()
  }

  const runFfmpegTool = async () => {
    setStatus('正在调用基座托管 FFmpeg 生成音频...')
    setProgress(5)
    try {
      const res = await generateAndProbeSample(
        { fileName: `tone-${frequency}hz.wav`, frequency },
        { onProgress: (p) => setProgress(p) },
      )
      setAudioResult({
        fileName: res.fileName,
        mediaUrl: res.mediaUrl,
        sizeBytes: res.sizeBytes,
      })
      setStatus(`FFmpeg 已生成 ${res.fileName}（${(res.sizeBytes / 1024).toFixed(1)} KB）`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err))
    }
  }

  const runPythonTool = async () => {
    setStatus('正在拉起应用隔离 uv Python 环境分析工作区...')
    setProgress(25)
    try {
      const res = await analyzeWithPython(
        { note: `当前同步工程数=${projects.length}；AI提示词=${prompt}` },
        { onProgress: (p) => setProgress(p) },
      )
      setPyResult(res)
      setStatus('Python 隔离环境分析完成')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err))
    }
  }

  const runAiChat = async () => {
    setAiReply('')
    try {
      if (desktop && bridge?.aiChatStream) {
        await bridge.aiChatStream(
          {
            model: 'okay/demo-llm',
            messages: [{ role: 'user', content: prompt }],
            stream: true,
            maxTokens: 256,
            temperature: 0.7,
          },
          (chunk) => {
            if (chunk.deltaText) setAiReply((prev) => prev + chunk.deltaText)
          },
        )
        return
      }
      setAiReply('请在桌面端登录账号或配置 BYOK 后使用流式 AI 助手。')
    } catch (err) {
      setAiReply(`调用失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  // Keep smokeEcho referenced in UI as quick workspace check
  const runWorkspaceCheck = async () => {
    const res = await smokeEcho({ message: `checked-at-${new Date().toISOString()}` })
    setStatus(`工作区读写正常：${res.writtenTo}`)
  }

  return (
    <div className="studio-wrap">
      <aside className="studio-side">
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>Media AI Studio</h2>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
            {desktop ? '🟢 桌面原生运行时' : '🌐 浏览器兼容模式'}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            className="studio-input"
            placeholder="新建项目名称..."
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="studio-btn" style={{ flex: 1 }} onClick={() => void addProject()}>
              + 创建并同步
            </button>
            <button className="studio-btn ghost" onClick={() => void refreshProjects()}>
              刷新
            </button>
          </div>
        </div>

        <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
          跨端同步项目 ({projects.length})
        </div>

        <div style={{ flex: 1, overflowY: 'auto' }}>
          {projects.map((p) => (
            <div key={p.recordId} className="project-item">
              <div style={{ fontSize: 13, fontWeight: 600 }}>{String(p.data.title ?? p.recordId)}</div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                来源：{String(p.data.createdFrom ?? 'sync')}
              </div>
            </div>
          ))}
          {projects.length === 0 && (
            <div style={{ fontSize: 12, color: '#94a3b8' }}>点击上方创建第一个跨端同步工程</div>
          )}
        </div>

        {desktop && bridge?.pickWorkspace && (
          <button
            className="studio-btn ghost"
            onClick={async () => {
              const dir = await bridge.pickWorkspace!()
              if (dir) setStatus(`已切换工作区：${dir}`)
            }}
          >
            切换本地工作区目录
          </button>
        )}
      </aside>

      <main className="studio-main">
        {!desktop && (
          <div
            className="studio-card"
            style={{ background: '#fffbeb', borderColor: '#fde68a', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <span style={{ fontSize: 13 }}>
              当前为 Web 预览模式，调用本地 FFmpeg 与 Python 将一键拉起桌面端。
            </span>
            <button className="studio-btn" onClick={() => openInDesktop('media-ai-studio')}>
              在 OkayBase 桌面端打开
            </button>
          </div>
        )}

        {status && (
          <div className="studio-card" style={{ padding: '10px 16px', background: '#eff6ff', borderColor: '#bfdbfe', fontSize: 13 }}>
            {status}
            {progress !== null && progress < 100 && (
              <div className="progress-track">
                <div className="progress-bar" style={{ width: `${progress}%` }} />
              </div>
            )}
          </div>
        )}

        <section className="studio-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>1. 本地 FFmpeg 音频工坊</h3>
              <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#64748b' }}>
                直接调用基座共享 FFmpeg 引擎，输出经由 <code>okayapp-media://</code> Range 流式协议播放
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select
                value={frequency}
                onChange={(e) => setFrequency(Number(e.target.value))}
                style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
              >
                <option value={440}>440 Hz (A4)</option>
                <option value={523}>523 Hz (C5)</option>
                <option value={659}>659 Hz (E5)</option>
              </select>
              <button className="studio-btn" onClick={() => void runFfmpegTool()}>
                生成并试听音频
              </button>
              <button className="studio-btn ghost" onClick={() => void runWorkspaceCheck()}>
                检查工作区
              </button>
            </div>
          </div>

          {audioResult && (
            <div style={{ marginTop: 14, padding: 12, borderRadius: 10, background: '#f8fafc' }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>
                {audioResult.fileName} · {(audioResult.sizeBytes / 1024).toFixed(1)} KB
              </div>
              <audio controls src={audioResult.mediaUrl} style={{ width: '100%' }} />
            </div>
          )}
        </section>

        <section className="studio-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>2. 隔离 uv Python 分析器</h3>
              <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#64748b' }}>
                自动创建并缓存应用专属虚拟环境，分析当前授权目录与工程文本
              </p>
            </div>
            <button className="studio-btn secondary" onClick={() => void runPythonTool()}>
              运行 Python 分析
            </button>
          </div>

          {pyResult && (
            <div className="metric-row">
              <div className="metric-tile">
                <div style={{ fontSize: 11, color: '#64748b' }}>词数统计</div>
                <div style={{ fontSize: 20, fontWeight: 700 }}>{pyResult.wordCount}</div>
              </div>
              <div className="metric-tile">
                <div style={{ fontSize: 11, color: '#64748b' }}>工作区文件数</div>
                <div style={{ fontSize: 20, fontWeight: 700 }}>{pyResult.workspaceFiles.length}</div>
              </div>
              <div className="metric-tile">
                <div style={{ fontSize: 11, color: '#64748b' }}>隔离环境路径</div>
                <div style={{ fontSize: 11.5, fontWeight: 600, wordBreak: 'break-all', marginTop: 4 }}>
                  {pyResult.pythonPrefix}
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="studio-card">
          <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>3. AI 创意助手（平台网关 / BYOK 流式直连）</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="studio-input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <button className="studio-btn" style={{ flexShrink: 0 }} onClick={() => void runAiChat()}>
              发送生成
            </button>
          </div>
          {aiReply && (
            <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: '#f8fafc', fontSize: 13.5, lineHeight: 1.55 }}>
              {aiReply}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
