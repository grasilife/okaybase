import { defineOkayApp } from '@okaybase/sdk'

export default defineOkayApp({
  appId: 'media-ai-studio',
  name: 'Media AI Studio',
  version: '1.0.0',
  tagline: '本机音视频格式转换、片段裁剪与极速导出',
  description:
    '专为桌面打造的轻量音视频处理工具。支持导入本地 MP3、WAV、M4A、MP4、MOV 文件，实时试听并查看编码参数，一键完成格式转换、片段裁剪、倍速与音量调节，导出后可直接在访达中定位成品文件。',
  category: 'create',
  accentColor: '#2563eb',
  homepageUrl: 'http://127.0.0.1:4120',
  screenshots: ['/api/assets/screenshots/media-ai-studio-1.png'],
  releaseNotes: '• 支持导入 MP3 / WAV / M4A / FLAC / MP4 / MOV 本地文件\n• 新增 0.75×–1.5× 变速与分贝增益调节\n• 支持导出成品一键定位到访达',
  features: [
    '支持 MP3、WAV、M4A、FLAC 与 MP4/MOV 等主流格式互转',
    '精准起止秒数裁剪、0.75×–1.5× 变速与音量增益调节',
    '全本地离线高速处理，支持一键在访达中定位导出文件',
  ],
  author: 'OkayBase Studio',
  permissions: ['fs:workspace', 'tool:ffmpeg', 'tool:python', 'ai:chat', 'db:sync'],
  runtimes: {
    ffmpeg: 'system',
    python: '3.12',
  },
})
