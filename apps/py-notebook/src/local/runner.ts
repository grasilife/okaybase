import fs from 'node:fs'
import path from 'node:path'
import { createLocalFn } from '@okaybase/sdk'
import { z } from 'zod'

const IMAGE_EXTS = new Set(['.svg', '.png', '.jpg', '.jpeg'])

export const runPythonCell = createLocalFn({
  name: 'runPythonCell',
  input: z.object({
    code: z.string().min(1),
  }),
  permissions: ['fs:workspace', 'tool:python'],
  runtimes: { python: '3.12' },
  webFallback: 'desktop-required',
  handler: async ({ input, ctx }) => {
    const start = Date.now()
    ctx.emitProgress(25, '正在准备 Python 运行环境...')
    const res = await ctx.tools.python.run({ code: input.code })
    ctx.emitProgress(95, '整理输出与生成文件...')

    const entries = await ctx.fs.listDir('.')
    const artifacts: Array<{ fileName: string; mediaUrl: string; sizeBytes: number }> = []
    for (const name of entries) {
      const ext = path.extname(name).toLowerCase()
      if (!IMAGE_EXTS.has(ext)) continue
      const fullPath = ctx.fs.resolvePath(name)
      const stat = fs.statSync(fullPath)
      if (!stat.isFile()) continue
      artifacts.push({
        fileName: name,
        mediaUrl: `${ctx.fs.toMediaUrl(fullPath)}&t=${Date.now()}`,
        sizeBytes: stat.size,
      })
    }

    ctx.emitProgress(100, '完成')
    return {
      exitCode: res.exitCode,
      stdout: res.stdout,
      stderr: res.stderr,
      durationMs: Date.now() - start,
      artifacts,
    }
  },
})
