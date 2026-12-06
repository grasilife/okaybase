import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createSyncClient,
  getDesktopDeepLink,
  getHostBridge,
  isDesktopHost,
  openInDesktop,
} from '@okaybase/sdk'
import { analyzeWithPython, generateAndProbeSample, smokeEcho } from './local/media.js'

const CLOUD_URL = 'http://127.0.0.1:4100'

function App() {
  const desktop = isDesktopHost()
  const bridge = getHostBridge()

  const [projects, setProjects] = useState<Array<{ recordId: string; data: Record<string, unknown> }>>([])
  const [newTitle, setNewTitle] = useState('4K Product Launch Cut')
  const [prompt, setPrompt] = useState('Suggest 3 editing cuts for a local AI demo reel.')
  const [aiReply, setAiReply] = useState('')
  const [localOutput, setLocalOutput] = useState('')
  const [mediaUrl, setMediaUrl] = useState('')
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
    setStatus('Generating audio sample via managed FFmpeg...')
    try {
      const res = await generateAndProbeSample(
        { fileName: 'demo-tone.wav', frequency: 440 },
        { onProgress: (p) => setProgress(p) },
      )
      setLocalOutput(JSON.stringify(res, null, 2))
      setMediaUrl(res.mediaUrl)
      setStatus('FFmpeg completed')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err))
    }
  }

  const runPythonTool = async () => {
    setStatus('Running isolated uv Python analyzer...')
    try {
      const res = await analyzeWithPython(
        { note: `Projects count=${projects.length}; prompt=${prompt}` },
        { onProgress: (p) => setProgress(p) },
      )
      setLocalOutput(JSON.stringify(res, null, 2))
      setStatus('Python completed')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err))
    }
  }

  const runEcho = async () => {
    try {
      const res = await smokeEcho({ message: 'ping-from-ui' })
      setLocalOutput(JSON.stringify(res, null, 2))
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err))
    }
  }

  const runAiChat = async () => {
    setAiReply('')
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
    setAiReply('Sign in on OkayBase Cloud or open inside OkayBase Desktop Host for AI gateway streaming.')
  }

  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif', maxWidth: 920, margin: '0 auto', padding: 24, color: '#0f172a' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Media AI Studio</h1>
          <p style={{ margin: '4px 0 0', color: '#475569', fontSize: 13 }}>
            Single TypeScript codebase running in{' '}
            <strong>{desktop ? 'OkayBase Desktop Host' : 'Web Browser'}</strong>
          </p>
        </div>
        {!desktop && (
          <button
            onClick={() => openInDesktop('media-ai-studio')}
            style={{
              background: '#111827',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              padding: '8px 14px',
              cursor: 'pointer',
            }}
          >
            Open in Desktop ({getDesktopDeepLink('media-ai-studio')})
          </button>
        )}
      </header>

      <section style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginBottom: 16 }}>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>1. Unified Synced Projects (Postgres + PGlite)</h2>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            style={{ flex: 1, padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }}
          />
          <button onClick={addProject} style={{ padding: '8px 14px' }}>
            Save & Sync
          </button>
          <button onClick={refreshProjects} style={{ padding: '8px 14px' }}>
            Refresh
          </button>
        </div>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          {projects.map((p) => (
            <li key={p.recordId}>
              <strong>{String(p.data.title ?? p.recordId)}</strong> ({String(p.data.createdFrom ?? 'sync')})
            </li>
          ))}
        </ul>
      </section>

      <section style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginBottom: 16 }}>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>2. Local Native Runtimes (`createLocalFn` + FFmpeg + `uv` Python)</h2>
        {!desktop && (
          <div style={{ background: '#fef3c7', padding: 10, borderRadius: 6, marginBottom: 12, fontSize: 13 }}>
            Running in browser mode: native tools fall back to Desktop Host handoff.
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={runFfmpegTool}>Run FFmpeg Tone Generator</button>
          <button onClick={runPythonTool}>Run Isolated uv Python</button>
          <button onClick={runEcho}>Run Workspace Echo</button>
        </div>
        {progress !== null && <p style={{ fontSize: 12, color: '#2563eb' }}>Progress: {progress}%</p>}
        {status && <p style={{ fontSize: 13, color: '#334155' }}>{status}</p>}
        {mediaUrl && (
          <div style={{ marginTop: 8 }}>
            <audio controls src={mediaUrl} />
          </div>
        )}
        {localOutput && (
          <pre style={{ background: '#f8fafc', padding: 12, borderRadius: 6, overflow: 'auto', fontSize: 12 }}>
            {localOutput}
          </pre>
        )}
      </section>

      <section style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>3. AI Gateway / BYOK Streaming</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            style={{ flex: 1, padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }}
          />
          <button onClick={runAiChat}>Stream AI</button>
        </div>
        {aiReply && (
          <pre style={{ background: '#f8fafc', padding: 12, borderRadius: 6, marginTop: 12, whiteSpace: 'pre-wrap' }}>
            {aiReply}
          </pre>
        )}
      </section>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
