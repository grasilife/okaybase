import { createCloudApp } from './app.js'

const port = Number(process.env.PORT ?? 4100)
const dataDir = process.env.OKAYBASE_CLOUD_DATA_DIR ?? './data/cloud'

const cloud = await createCloudApp({
  dataDir,
  seedExternal: true,
  r2:
    process.env.R2_ENDPOINT &&
    process.env.R2_BUCKET &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY
      ? {
          endpoint: process.env.R2_ENDPOINT,
          bucket: process.env.R2_BUCKET,
          accessKeyId: process.env.R2_ACCESS_KEY_ID,
          secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
        }
      : undefined,
})

const bunGlobal = (globalThis as { Bun?: { serve: (opts: unknown) => { port: number } } }).Bun

if (bunGlobal) {
  const server = bunGlobal.serve({
    port,
    hostname: '127.0.0.1',
    fetch: cloud.app.fetch,
  })
  console.log(`[okaybase-cloud] Bun server listening on http://127.0.0.1:${server.port}`)
} else {
  const handle = await cloud.listenNode(port)
  console.log(`[okaybase-cloud] Node server listening on ${handle.url}`)
}
