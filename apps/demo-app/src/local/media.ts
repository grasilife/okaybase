import fs from 'node:fs'
import { createLocalFn } from '@okaybase/sdk'
import { z } from 'zod'

export const generateAndProbeSample = createLocalFn({
  name: 'generateAndProbeSample',
  input: z.object({
    fileName: z.string().default('sample-tone.wav'),
    frequency: z.number().int().min(100).max(2000).default(440),
  }),
  permissions: ['fs:workspace', 'tool:ffmpeg'],
  runtimes: { ffmpeg: 'system' },
  webFallback: 'desktop-required',
  handler: async ({ input, ctx }) => {
    const outPath = ctx.fs.resolvePath(input.fileName)
    ctx.emitProgress(10, 'Running managed FFmpeg...')
    const res = await ctx.tools.ffmpeg.run(
      [
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=${input.frequency}:duration=0.5`,
        outPath,
      ],
      {
        durationSec: 0.5,
        onProgress: (pct) => ctx.emitProgress(pct, `FFmpeg ${pct}%`),
      },
    )
    const stat = fs.statSync(outPath)
    return {
      fileName: input.fileName,
      resolvedPath: outPath,
      mediaUrl: ctx.fs.toMediaUrl(outPath),
      sizeBytes: stat.size,
      ffmpegExit: res.exitCode,
    }
  },
})

export const analyzeWithPython = createLocalFn({
  name: 'analyzeWithPython',
  input: z.object({
    note: z.string().default('OkayBase unified local Python execution'),
  }),
  permissions: ['fs:workspace', 'tool:python'],
  runtimes: { python: '3.12' },
  webFallback: 'desktop-required',
  handler: async ({ input, ctx }) => {
    ctx.emitProgress(25, 'Preparing isolated uv Python venv...')
    const noteFile = await ctx.fs.writeText('analysis-input.txt', input.note)
    const pyCode = [
      'import json, os, sys',
      'note_path = sys.argv[1]',
      'with open(note_path, "r", encoding="utf-8") as f: text = f.read()',
      'files = sorted(os.listdir(os.path.dirname(note_path)))',
      'print(json.dumps({"pythonPrefix": sys.prefix, "wordCount": len(text.split()), "charCount": len(text), "workspaceFiles": files}))',
    ].join('\n')

    const res = await ctx.tools.python.run({ code: pyCode }, [noteFile])
    if (res.exitCode !== 0) {
      throw new Error(`Python exited with ${res.exitCode}: ${res.stderr}`)
    }
    ctx.emitProgress(100, 'Python analysis complete')
    return JSON.parse(res.stdout.trim()) as {
      pythonPrefix: string
      wordCount: number
      charCount: number
      workspaceFiles: string[]
    }
  },
})

export const smokeEcho = createLocalFn({
  name: 'smokeEcho',
  input: z.object({ message: z.string() }),
  permissions: ['fs:workspace'],
  webFallback: 'desktop-required',
  handler: async ({ input, ctx }) => {
    const out = await ctx.fs.writeText('smoke-echo.txt', input.message)
    return { echoed: input.message, writtenTo: out, appId: ctx.appId }
  },
})
