import { defineOkayApp } from '@okaybase/sdk'

export default defineOkayApp({
  appId: 'media-ai-studio',
  name: 'Media AI Studio',
  version: '1.0.0',
  tagline: '本地 FFmpeg 音视频生成 · 隔离 Python 分析 · 云端跨端同步',
  description:
    '基于 OkayBase 三端统一框架构建的音视频 AI 工坊：一份 TypeScript 代码同时在浏览器与桌面端运行，在桌面端直接调用托管 FFmpeg、uv 隔离 Python 虚拟环境与流式 AI 网关。',
  category: 'create',
  accentColor: '#2563eb',
  features: [
    '本地托管 FFmpeg 引擎实时生成并流式播放音频素材',
    '应用级隔离 uv Python 虚拟环境，零系统依赖跑文本与媒体分析',
    '内置 PGlite 离线数据库，桌面端修改毫秒同步至云端与 Web 端',
  ],
  author: 'OkayBase Studio',
  permissions: ['fs:workspace', 'tool:ffmpeg', 'tool:python', 'ai:chat', 'db:sync'],
  runtimes: {
    ffmpeg: 'system',
    python: '3.12',
  },
})
