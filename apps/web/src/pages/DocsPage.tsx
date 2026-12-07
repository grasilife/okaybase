import React, { useState } from 'react'
import { CLOUD_URL, type AuthSession } from '../types.js'

const DOC_SECTIONS = [
  { id: 'quickstart', title: '5 分钟快速上手' },
  { id: 'manifest', title: '应用清单 (defineOkayApp)' },
  { id: 'localfn', title: '调用本机 FFmpeg / Python' },
  { id: 'publish', title: 'CLI 打包与差分发布' },
  { id: 'submit', title: '双轨上架与提交外部软件' },
] as const

export function DocsPage({
  session,
  onPublished,
  onRequireLogin,
}: {
  session: AuthSession | null
  onPublished: () => Promise<void>
  onRequireLogin: () => void
}) {
  const [sec, setSec] = useState<(typeof DOC_SECTIONS)[number]['id']>('quickstart')

  const [name, setName] = useState('')
  const [appId, setAppId] = useState('')
  const [category, setCategory] = useState<'agents' | 'develop' | 'create' | 'utilities'>('agents')
  const [author, setAuthor] = useState('')
  const [tagline, setTagline] = useState('')
  const [homepageUrl, setHomepageUrl] = useState('https://')
  const [macKind, setMacKind] = useState<'webpage' | 'zip' | 'dmg' | 'cli'>('webpage')
  const [macUrl, setMacUrl] = useState('https://')
  const [winUrl, setWinUrl] = useState('https://')
  const [desc, setDesc] = useState('')
  const [submitMsg, setSubmitMsg] = useState<string | null>(null)

  const handleSubmitExternal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!session?.token) {
      onRequireLogin()
      return
    }
    const resp = await fetch(`${CLOUD_URL}/api/registry/external`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({
        appId: appId.trim().toLowerCase(),
        name: name.trim(),
        version: '1.0.0',
        tagline: tagline.trim(),
        description: desc.trim() || tagline.trim(),
        category,
        author: author.trim() || session.user.name,
        homepageUrl: homepageUrl.trim(),
        platforms: {
          ...(macUrl.trim().length > 8 ? { macos: { kind: macKind, url: macUrl.trim() } } : {}),
          ...(winUrl.trim().length > 8 ? { windows: { kind: 'webpage', url: winUrl.trim() } } : {}),
        },
      }),
    })
    if (!resp.ok) {
      setSubmitMsg(`提交失败：${await resp.text()}`)
      return
    }
    setSubmitMsg(`已提交上架「${name.trim()}」，桌面商店与网页市场现已同步可见。`)
    setName('')
    setAppId('')
    setTagline('')
    setDesc('')
    await onPublished()
  }

  return (
    <div className="page-wrap">
      <div className="container">
        <div className="docs-layout">
          <aside className="docs-nav">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-tertiary)', padding: '0 12px 8px' }}>
              DEVELOPER DOCS
            </div>
            {DOC_SECTIONS.map((s) => (
              <button
                key={s.id}
                className={`docs-nav-btn ${sec === s.id ? 'active' : ''}`}
                onClick={() => setSec(s.id)}
              >
                {s.title}
              </button>
            ))}
          </aside>

          <div>
            {sec === 'quickstart' && (
              <div>
                <h1 style={{ margin: '0 0 10px' }}>5 分钟开发并发布一个跨端 AI 应用</h1>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                  无需在开发者电脑上分别维护 Xcode 与 Windows 编译机。用标准 Vite + TypeScript 创建工程后，即可在 Web 预览并生成标准 <code>.okpkg</code> 差分包，用户点击即可安装为独立的 macOS <code>.app</code>。
                </p>
                <pre className="code-block">{`# 1. 使用脚手架初始化统一应用工程
npx @okaybase/create-app my-ai-tool
cd my-ai-tool && pnpm install

# 2. 同时构建 Web 版 (dist-web/) 与桌面插件包 (dist-okpkg/)
pnpm build

# 3. 签名并发布到 OkayBase 应用市场（自动去重增量上传）
npx okaybase publish --registry http://127.0.0.1:4100`}</pre>
              </div>
            )}

            {sec === 'manifest' && (
              <div>
                <h1 style={{ margin: '0 0 10px' }}>应用清单与市场元数据 (okaybase.config.ts)</h1>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                  通过 <code>defineOkayApp</code> 声明应用的图标色彩、分类、权限需求、托管运行时（FFmpeg / Python）以及商店展示截图与更新日志。
                </p>
                <pre className="code-block">{`import { defineOkayApp } from '@okaybase/sdk'

export default defineOkayApp({
  appId: 'media-ai-studio',
  name: 'Media AI Studio',
  version: '1.0.0',
  category: 'create',
  tagline: '本机音视频格式转换、片段裁剪与极速导出',
  screenshots: ['/api/assets/screenshots/media-ai-studio-1.png'],
  permissions: ['fs:workspace', 'tool:ffmpeg', 'tool:python', 'db:sync'],
  runtimes: { ffmpeg: 'system', python: '3.12' },
})`}</pre>
              </div>
            )}

            {sec === 'localfn' && (
              <div>
                <h1 style={{ margin: '0 0 10px' }}>安全调用本机 FFmpeg 与独立 Python</h1>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                  在 <code>src/local/</code> 中使用 <code>createLocalFn</code> 编写服务端/本地函数。在 Web 端可优雅降级或一键深链唤起桌面端；在桌面端则自动透传至基座受控 Worker 执行并返回 <code>okayapp-media://</code> 流式地址。
                </p>
                <pre className="code-block">{`import { createLocalFn } from '@okaybase/sdk'
import { z } from 'zod'

export const clipAudio = createLocalFn({
  name: 'clipAudio',
  input: z.object({ sourceFile: z.string(), startSec: z.number(), outFile: z.string() }),
  permissions: ['fs:workspace', 'tool:ffmpeg'],
  runtimes: { ffmpeg: 'system' },
  handler: async ({ input, ctx }) => {
    const outPath = ctx.fs.resolvePath(input.outFile)
    await ctx.tools.ffmpeg.run(['-ss', String(input.startSec), '-i', ctx.fs.resolvePath(input.sourceFile), outPath])
    return { mediaUrl: ctx.fs.toMediaUrl(outPath) }
  },
})`}</pre>
              </div>
            )}

            {sec === 'publish' && (
              <div>
                <h1 style={{ margin: '0 0 10px' }}>CLI 差分打包与验证流程</h1>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                  每次发布仅上传 SHA-256 发生变更的文件块，Cloud 注册表通过 Ed25519 私钥为版本信封签名。客户端安装时本地校验签名与 CRL 吊销名单。
                </p>
                <pre className="code-block">{`# 校验包签名与完整性
npx okaybase verify --app-id media-ai-studio --registry http://127.0.0.1:4100

# 无基座机器也可生成独立安装包目录
npx okaybase pack-standalone --pkg dist-okpkg --template /path/to/host --out ./release`}</pre>
              </div>
            )}

            {sec === 'submit' && (
              <div>
                <h1 style={{ margin: '0 0 10px' }}>提交外部 / 老牌 Agent 软件至市场</h1>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65, marginBottom: 20 }}>
                  尚未接入 OkayBase SDK 的应用同样可提交 Mac / Windows 官方安装包或命令行安装方式，快速获得曝光并支持在客户端检测与一键安装。
                </p>

                <form onSubmit={(e) => void handleSubmitExternal(e)} style={{ maxWidth: 640, background: '#f5f5f7', padding: 24, borderRadius: 14 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>应用名称</label>
                      <input className="field-input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="如：Continue" />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>应用 ID (英文小写)</label>
                      <input className="field-input" required value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="如：continue-dev" />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>分类</label>
                      <select className="field-input" value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
                        <option value="agents">AI Agent</option>
                        <option value="develop">开发与 IDE</option>
                        <option value="create">创作工具</option>
                        <option value="utilities">效率工具</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>开发商 / 组织</label>
                      <input className="field-input" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="组织名" />
                    </div>
                  </div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>一句话亮点</label>
                  <input className="field-input" required value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="一句话描述核心能力" />
                  <label style={{ fontSize: 12, fontWeight: 600 }}>官网链接</label>
                  <input className="field-input" required value={homepageUrl} onChange={(e) => setHomepageUrl(e.target.value)} />
                  <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>macOS 类型</label>
                      <select className="field-input" value={macKind} onChange={(e) => setMacKind(e.target.value as typeof macKind)}>
                        <option value="webpage">官网下载页</option>
                        <option value="zip">直链 .zip</option>
                        <option value="dmg">直链 .dmg</option>
                        <option value="cli">CLI 命令</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>macOS 地址</label>
                      <input className="field-input" value={macUrl} onChange={(e) => setMacUrl(e.target.value)} />
                    </div>
                  </div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Windows 下载地址</label>
                  <input className="field-input" value={winUrl} onChange={(e) => setWinUrl(e.target.value)} />
                  <label style={{ fontSize: 12, fontWeight: 600 }}>详细介绍</label>
                  <textarea
                    className="field-input"
                    style={{ height: 84, paddingTop: 8 }}
                    value={desc}
                    onChange={(e) => setDesc(e.target.value)}
                    placeholder="介绍功能、支持系统与环境要求"
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                    <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      {session ? `将以 ${session.user.email} 身份提交` : '提交需要登录账号'}
                    </span>
                    <button type="submit" className="btn-blue">
                      {session ? '提交至商店目录' : '登录并提交'}
                    </button>
                  </div>
                  {submitMsg && (
                    <div style={{ marginTop: 12, padding: 10, borderRadius: 8, background: '#e8f3ff', color: '#0066cc', fontSize: 13 }}>
                      {submitMsg}
                    </div>
                  )}
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
