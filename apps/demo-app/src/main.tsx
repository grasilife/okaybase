import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { getHostBridge, isDesktopHost, openInDesktop } from '@okaybase/sdk'
import {
  createDemoClip,
  deleteWorkspaceMedia,
  listWorkspaceMedia,
  probeMedia,
  processMedia,
} from './local/media.js'
import './styles.css'

interface MediaItem {
  fileName: string
  ext: string
  sizeBytes: number
  isVideo: boolean
  mediaUrl: string
  modifiedMs: number
}

interface MediaInfo {
  durationSec: number
  bitrateKbps: number | null
  audioCodec: string | null
  sampleRate: string | null
  channels: string | null
  videoCodec: string | null
  resolution: string | null
  isVideo: boolean
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function App() {
  const desktop = isDesktopHost()
  const bridge = getHostBridge()

  const [files, setFiles] = useState<MediaItem[]>([])
  const [selectedName, setSelectedName] = useState<string | null>(null)
  const [info, setInfo] = useState<MediaInfo | null>(null)
  const [format, setFormat] = useState<'mp3' | 'm4a' | 'wav' | 'mp4'>('mp3')
  const [startSec, setStartSec] = useState('0')
  const [endSec, setEndSec] = useState('')
  const [speed, setSpeed] = useState<number>(1)
  const [volumeDb, setVolumeDb] = useState<number>(0)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const selectedFile = files.find((f) => f.fileName === selectedName) ?? null

  const refreshFiles = async (selectTarget?: string) => {
    if (!desktop) return
    const list = await listWorkspaceMedia({})
    setFiles(list)
    if (selectTarget) {
      setSelectedName(selectTarget)
    } else if (list.length > 0 && (!selectedName || !list.some((f) => f.fileName === selectedName))) {
      setSelectedName(list[0]!.fileName)
    } else if (list.length === 0) {
      setSelectedName(null)
    }
  }

  useEffect(() => {
    void refreshFiles().catch(() => {})
  }, [])

  useEffect(() => {
    if (!selectedFile || !desktop) {
      setInfo(null)
      return
    }
    setInfo(null)
    void probeMedia({ fileName: selectedFile.fileName })
      .then((res) => {
        setInfo(res)
        setStartSec('0')
        setEndSec(res.durationSec > 0 ? String(res.durationSec) : '')
      })
      .catch(() => {})
  }, [selectedFile?.fileName])

  const handleImport = async () => {
    if (!bridge?.pickMediaFile) return
    const picked = await bridge.pickMediaFile()
    if (!picked) return
    setStatusMsg(`已导入 ${picked.fileName}`)
    await refreshFiles(picked.fileName)
  }

  const handleDemoClip = async () => {
    setBusy(true)
    setProgress(15)
    setStatusMsg('正在准备 5 秒示例音轨...')
    try {
      const res = await createDemoClip(
        { fileName: '示例音轨-C大调和弦.wav' },
        { onProgress: (p) => setProgress(p) },
      )
      setStatusMsg(`已加载 ${res.fileName}`)
      await refreshFiles(res.fileName)
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const handleExport = async () => {
    if (!selectedFile) return
    setBusy(true)
    setProgress(8)
    setStatusMsg('正在导出处理后的文件...')
    try {
      const parsedStart = Math.max(0, Number(startSec) || 0)
      const parsedEnd = endSec.trim() ? Number(endSec) : null
      const res = await processMedia(
        {
          sourceFile: selectedFile.fileName,
          outputFormat: format,
          startSec: parsedStart,
          endSec: parsedEnd,
          speed,
          volumeDb,
        },
        { onProgress: (p) => setProgress(p) },
      )
      setStatusMsg(`导出完成：${res.fileName}`)
      await refreshFiles(res.fileName)
    } catch (err) {
      setStatusMsg(`导出失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const handleDelete = async (fileName: string) => {
    await deleteWorkspaceMedia({ fileName })
    setStatusMsg(`已移除 ${fileName}`)
    await refreshFiles()
  }

  return (
    <div className="media-shell">
      <aside className="media-sidebar">
        <div className="traffic-drag" />

        <div className="side-actions">
          <button
            className="btn-primary"
            disabled={!desktop || busy}
            onClick={() => void handleImport()}
          >
            导入本地音视频
          </button>
          <button
            className="btn-secondary"
            data-testid="btn-demo-clip"
            disabled={!desktop || busy}
            onClick={() => void handleDemoClip()}
          >
            加载示例音轨
          </button>
        </div>

        <div className="side-section-label">媒体文件 ({files.length})</div>

        <div className="media-list">
          {files.map((item) => (
            <button
              key={item.fileName}
              className={`media-item ${item.fileName === selectedName ? 'active' : ''}`}
              onClick={() => setSelectedName(item.fileName)}
            >
              <span className="ext-pill">{item.ext}</span>
              <div className="media-item-meta">
                <div className="media-item-name">{item.fileName}</div>
                <div className="media-item-sub">{formatSize(item.sizeBytes)}</div>
              </div>
            </button>
          ))}
        </div>
      </aside>

      <main className="media-main">
        <header className="main-drag">
          <span className="main-drag-title">Media AI Studio</span>
        </header>

        <div className="main-content">
          <div className="workspace-max">
            {!desktop && (
              <div className="web-banner">
                <span>浏览器无法直接调用本机编解码器，请在桌面端使用。</span>
                <button className="btn-primary" onClick={() => openInDesktop('media-ai-studio')}>
                  在桌面端打开
                </button>
              </div>
            )}

            {!selectedFile ? (
              <div className="empty-stage">
                <div className="empty-icon-circle">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M9 18V5l12-2v13" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                  </svg>
                </div>
                <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>导入音视频文件开始编辑</h2>
                <p style={{ margin: '0 0 20px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
                  支持 MP3、WAV、M4A、FLAC 与 MP4、MOV，本地离线极速转换与裁剪。
                </p>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button className="btn-primary" disabled={!desktop} onClick={() => void handleImport()}>
                    选择本地文件
                  </button>
                  <button className="btn-secondary" disabled={!desktop} onClick={() => void handleDemoClip()}>
                    生成 5 秒示例音轨
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="file-header">
                  <h1 className="file-title">{selectedFile.fileName}</h1>
                  <div className="file-actions">
                    {bridge?.revealInFinder && (
                      <button
                        className="btn-secondary"
                        onClick={() => void bridge.revealInFinder!(selectedFile.fileName)}
                      >
                        在访达中显示
                      </button>
                    )}
                    <button
                      className="btn-secondary danger"
                      onClick={() => void handleDelete(selectedFile.fileName)}
                    >
                      删除
                    </button>
                  </div>
                </div>

                <div className="player-stage">
                  <div className="spec-pills">
                    <span className="spec-pill">{selectedFile.ext}</span>
                    <span className="spec-pill">{formatSize(selectedFile.sizeBytes)}</span>
                    {info?.durationSec ? <span className="spec-pill">{info.durationSec} 秒</span> : null}
                    {info?.sampleRate ? <span className="spec-pill">{info.sampleRate}</span> : null}
                    {info?.resolution ? <span className="spec-pill">{info.resolution}</span> : null}
                    {info?.bitrateKbps ? <span className="spec-pill">{info.bitrateKbps} kbps</span> : null}
                  </div>

                  {selectedFile.isVideo ? (
                    <video
                      key={selectedFile.mediaUrl}
                      controls
                      src={selectedFile.mediaUrl}
                      style={{ width: '100%', maxHeight: 280, borderRadius: 10, background: '#000' }}
                    />
                  ) : (
                    <audio
                      key={selectedFile.mediaUrl}
                      controls
                      src={selectedFile.mediaUrl}
                      style={{ width: '100%' }}
                    />
                  )}
                </div>

                <div className="editor-panel">
                  <h3 className="panel-heading">格式转换与剪辑</h3>

                  <div className="form-grid">
                    <div>
                      <span className="field-label">导出格式</span>
                      <div className="seg-group">
                        {(['mp3', 'm4a', 'wav', 'mp4'] as const).map((fmt) => (
                          <button
                            key={fmt}
                            className={`seg-btn ${format === fmt ? 'active' : ''}`}
                            onClick={() => setFormat(fmt)}
                          >
                            {fmt.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="field-label">播放倍速</span>
                      <div className="seg-group">
                        {[0.75, 1, 1.25, 1.5].map((sp) => (
                          <button
                            key={sp}
                            className={`seg-btn ${speed === sp ? 'active' : ''}`}
                            onClick={() => setSpeed(sp)}
                          >
                            {sp}×
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="field-label">片段裁剪（秒）</span>
                      <div className="trim-row">
                        <input
                          className="num-input"
                          type="number"
                          min="0"
                          step="0.5"
                          value={startSec}
                          onChange={(e) => setStartSec(e.target.value)}
                        />
                        <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>至</span>
                        <input
                          className="num-input"
                          type="number"
                          min="0"
                          step="0.5"
                          placeholder="末尾"
                          value={endSec}
                          onChange={(e) => setEndSec(e.target.value)}
                        />
                      </div>
                    </div>

                    <div>
                      <span className="field-label">
                        音量增益：{volumeDb > 0 ? `+${volumeDb}` : volumeDb} dB
                      </span>
                      <input
                        type="range"
                        min={-6}
                        max={6}
                        step={1}
                        value={volumeDb}
                        onChange={(e) => setVolumeDb(Number(e.target.value))}
                        style={{ width: '100%', accentColor: '#007aff', marginTop: 6 }}
                      />
                    </div>
                  </div>

                  <div className="export-footer">
                    <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      将保存为工作区新文件并保留原文件
                    </span>
                    <button
                      className="btn-primary"
                      disabled={busy}
                      onClick={() => void handleExport()}
                    >
                      {busy ? '处理中…' : `导出为 ${format.toUpperCase()}`}
                    </button>
                  </div>

                  {statusMsg && (
                    <div className="status-bar">
                      <div>{statusMsg}</div>
                      {progress !== null && (
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${progress}%` }} />
                        </div>
                      )}
                    </div>
                  )}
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
