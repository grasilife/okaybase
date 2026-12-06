import { defineOkayApp } from '@okaybase/sdk'

export default defineOkayApp({
  appId: '{{APP_ID}}',
  name: '{{APP_NAME}}',
  version: '0.1.0',
  description: 'Unified Server + Web + Desktop AI App built with OkayBase',
  permissions: ['fs:workspace', 'ai:chat', 'db:sync'],
})
