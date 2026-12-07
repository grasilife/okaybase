import React from 'react'

const ROWS = [
  {
    dim: '跨平台编译成本',
    okay: '开发者仅用一台电脑编写标准 TypeScript，一次发布即可跑在 macOS、Windows 与 Web',
    electron: '每个应用需分别在 macOS & Windows CI 上打签名 dmg/exe，维护复杂',
    tauri: 'Rust 原生依赖经常需实机交叉编译工具链与各平台 SDK',
    web: '无需打包，但无法突破浏览器沙箱',
  },
  {
    dim: '单应用分发体积',
    okay: 'KB–MB 级文件级差分包（共享基座外壳与内容寻址缓存），秒级安装',
    electron: '每个应用重复内置 ~150MB Chromium + Node 副本',
    tauri: '虽轻量化（~10MB），但重型媒体/Python 依赖仍需自打包',
    web: '零安装包',
  },
  {
    dim: '本地 FFmpeg / Python',
    okay: '基座统一托管 FFmpeg 与独立 uv Python 虚拟环境，应用免配置直接调用',
    electron: '需自行打包并签名几十 MB 二进制并处理各平台动态库',
    tauri: '需手动绑定 Sidecar 二进制并自己管理虚拟环境升级',
    web: '受限于浏览器或依赖慢速 WASM 性能瓶颈',
  },
  {
    dim: '真本机桌面体验',
    okay: '在 ~/Applications 生成独立 .app（专属图标、Info.plist、codesign、程序坞与聚焦搜索）',
    electron: '原生 .app 体验完整',
    tauri: '原生 .app 体验完整',
    web: '只能以浏览器标签页或受限 PWA 运行',
  },
  {
    dim: '登录 / 支付 / AI 网关',
    okay: '开箱内建注册登录、RFC 8252 桌面一键授权、信用点余额账本、Stripe 与 BYOK 代理',
    electron: '每个新应用从零重造登录、回调、计费与密钥保护',
    tauri: '需全部自行搭建后端与客户端鉴权流程',
    web: '需自研账号、支付与 AI 配额系统',
  },
  {
    dim: '增量更新 (OTA)',
    okay: '只下载变更文件的 CAS SHA-256 哈希块 + 秒级版本回滚 + 安全吊销列表 CRL',
    electron: '多为全量或块级大包替换，回滚需自行实现',
    tauri: '内置全量安装包更新，缺少跨应用共享块去重',
    web: '刷新即更新',
  },
  {
    dim: '外部/老 AI 软件兼容',
    okay: '原生支持与 Claude、Codex、Cursor、Ollama 等外部软件同台展示并一键下载/探测已装状态',
    electron: '无分发市场概念',
    tauri: '无分发市场概念',
    web: '只能放超链接，无法检测本机安装或自动解压进应用程序',
  },
]

export function ComparePage({ onGoDocs }: { onGoDocs: () => void }) {
  return (
    <div className="page-wrap">
      <div className="container">
        <div style={{ marginBottom: 32 }}>
          <h1 style={{ fontSize: 34, fontWeight: 700, margin: '0 0 10px' }}>特性架构与方案对比</h1>
          <p style={{ fontSize: 15.5, color: 'var(--text-secondary)', margin: 0, maxWidth: 740, lineHeight: 1.6 }}>
            OkayBase 把“基座 + 应用市场 + 云端登录计费同步 + 本机受控运行时”合并成统一底座，同时兼容市面上尚未迁移的成熟 AI Agent 软件。
          </p>
        </div>

        <table className="compare-table">
          <thead>
            <tr>
              <th style={{ width: '16%' }}>评估维度</th>
              <th className="highlight" style={{ width: '25%' }}>OkayBase 统一基座</th>
              <th style={{ width: '20%' }}>传统 Electron 单体</th>
              <th style={{ width: '20%' }}>Tauri 自研单应用</th>
              <th style={{ width: '19%' }}>纯 Web SaaS</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.dim}>
                <td style={{ fontWeight: 700, color: 'var(--text)' }}>{r.dim}</td>
                <td className="highlight">{r.okay}</td>
                <td>{r.electron}</td>
                <td>{r.tauri}</td>
                <td>{r.web}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ marginTop: 40, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 18 }}>
          <div className="pillar-card">
            <div className="pillar-num">SECURITY SANDBOX</div>
            <h3>工作区目录隔离与权限审计</h3>
            <p>每个应用只能读写授权的工作区目录，所有本地命令、路径解析与 AI 请求经由主进程与独立 Node Worker 审计放行。</p>
          </div>
          <div className="pillar-card">
            <div className="pillar-num">OFFLINE-FIRST SYNC</div>
            <h3>端云 PGlite 毫秒增量同步</h3>
            <p>客户端本地内置 PGlite Postgres 实例，断网可读写；联网时自动通过 Cursor Offset 拉取和推送变更记录。</p>
          </div>
          <div className="pillar-card">
            <div className="pillar-num">HYBRID DISTRIBUTION</div>
            <h3>双轨上架增曝光与装机效率</h3>
            <p>既有软件无需改造即可提交官网/Mac/Win 安装包并接入检测，已接入架构的应用额外享受差分更新与云同步红利。</p>
          </div>
        </div>

        <div style={{ marginTop: 32, display: 'flex', justifyContent: 'center' }}>
          <button className="btn-blue" onClick={onGoDocs}>
            阅读开发者接入文档 →
          </button>
        </div>
      </div>
    </div>
  )
}
