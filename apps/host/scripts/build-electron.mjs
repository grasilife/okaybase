import fs from 'node:fs'
import path from 'node:path'
import * as esbuild from 'esbuild'

const root = process.cwd()
const outDir = path.join(root, '.vite', 'build')
fs.mkdirSync(outDir, { recursive: true })

await Promise.all([
  esbuild.build({
    entryPoints: [path.join(root, 'electron', 'main.ts')],
    outfile: path.join(outDir, 'main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
  }),
  esbuild.build({
    entryPoints: [path.join(root, 'electron', 'preload-shell.ts')],
    outfile: path.join(outDir, 'preload-shell.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
  }),
  esbuild.build({
    entryPoints: [path.join(root, 'electron', 'preload-app.ts')],
    outfile: path.join(outDir, 'preload-app.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
  }),
  esbuild.build({
    entryPoints: [path.join(root, 'electron', 'runtime-worker.ts')],
    outfile: path.join(outDir, 'runtime-worker.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    external: ['electron', '@electric-sql/pglite', 'node:*'],
    banner: {
      js: `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);`,
    },
  }),
])

console.log('[host] Built Electron main, preloads, and runtime-worker into .vite/build')
