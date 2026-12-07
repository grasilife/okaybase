import { createLocalFn } from '@okaybase/sdk'
import { z } from 'zod'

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
    ctx.emitProgress(30, 'Initializing isolated uv Python venv...')
    const res = await ctx.tools.python.run({ code: input.code })
    ctx.emitProgress(100, 'Done')
    return {
      exitCode: res.exitCode,
      stdout: res.stdout,
      stderr: res.stderr,
      durationMs: Date.now() - start,
    }
  },
})
