import { defineOkayApp } from '@okaybase/sdk'

export default defineOkayApp({
  appId: 'media-ai-studio',
  name: 'Media AI Studio',
  version: '1.0.0',
  description: 'Unified Server + Web + Desktop AI media & Python workflow app',
  author: 'OkayBase',
  permissions: ['fs:workspace', 'tool:ffmpeg', 'tool:python', 'ai:chat', 'db:sync'],
  runtimes: {
    ffmpeg: 'system',
    python: '3.12',
  },
})
