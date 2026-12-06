import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildOkpkgLocalAndManifests, stripLocalHandlersForUi } from '../src/index.js'

const tempDirs: string[] = []
function makeTempDir(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'okaybase-vite-test-'))
  tempDirs.push(d)
  return d
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('@okaybase/vite-plugin', () => {
  it('strips handler bodies and node:* imports for Web UI bundles', () => {
    const input = `
      import fs from 'node:fs'
      import { createLocalFn } from '@okaybase/sdk'

      export const secretLocalTool = createLocalFn({
        name: 'secretLocalTool',
        permissions: ['fs:workspace'],
        webFallback: 'desktop-required',
        handler: async ({ input }) => {
          return fs.readFileSync('SECRET_LOCAL_ONLY_MARKER', 'utf8')
        },
      })
    `
    const stripped = stripLocalHandlersForUi(input, 'src/local/tool.ts')
    expect(stripped).not.toContain('SECRET_LOCAL_ONLY_MARKER')
    expect(stripped).not.toContain("from 'node:fs'")
    expect(stripped).toContain("name: 'secretLocalTool'")
    expect(stripped).toContain("webFallback: 'desktop-required'")
  })

  it('builds local/handlers.mjs, manifest.json, and files.json for .okpkg', async () => {
    const dir = makeTempDir()
    fs.mkdirSync(path.join(dir, 'src', 'local'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'dist-okpkg', 'ui'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'dist-okpkg', 'ui', 'index.html'), '<h1>Demo</h1>')

    fs.writeFileSync(
      path.join(dir, 'okaybase.config.json'),
      JSON.stringify({
        appId: 'plugin-demo',
        name: 'Plugin Demo',
        version: '1.2.3',
        permissions: ['ai:chat'],
      }),
    )

    fs.writeFileSync(
      path.join(dir, 'src', 'local', 'sample.ts'),
      `
      export const hello = {
        __okayLocalMeta: {
          name: 'hello',
          permissions: ['fs:workspace', 'tool:ffmpeg'],
          runtimes: { ffmpeg: '7.1' },
          webFallback: 'desktop-required',
        },
        handler: async ({ input }) => ({ ok: true, input }),
      }
      `,
    )

    const { manifest, fileManifest } = await buildOkpkgLocalAndManifests({
      root: dir,
      outDirOkpkg: path.join(dir, 'dist-okpkg'),
      localDir: 'src/local',
    })

    expect(manifest.appId).toBe('plugin-demo')
    expect(manifest.version).toBe('1.2.3')
    expect(manifest.permissions).toEqual(
      expect.arrayContaining(['ai:chat', 'fs:workspace', 'tool:ffmpeg']),
    )
    expect(manifest.runtimes.ffmpeg).toBe('7.1')
    expect(fileManifest.files['ui/index.html']).toBeDefined()
    expect(fileManifest.files['local/handlers.mjs']).toBeDefined()
  })
})
