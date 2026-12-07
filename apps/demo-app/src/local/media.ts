import fs from 'node:fs'
import path from 'node:path'
import { createLocalFn } from '@okaybase/sdk'
import { z } from 'zod'

const MEDIA_EXTS = new Set(['.wav', '.mp3', '.m4a', '.aac', '.flac', '.mp4', '.mov', '.webm'])
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm'])

export const listWorkspaceMedia = createLocalFn({
  name: 'listWorkspaceMedia',
  input: z.object({}).default({}),
  permissions: ['fs:workspace'],
  webFallback: 'desktop-required',
  handler: async ({ ctx }) => {
    const names = await ctx.fs.listDir('.')
    const items = []
    for (const name of names) {
      const ext = path.extname(name).toLowerCase()
      if (!MEDIA_EXTS.has(ext)) continue
      const fullPath = ctx.fs.resolvePath(name)
      const stat = fs.statSync(fullPath)
      if (!stat.isFile()) continue
      items.push({
        fileName: name,
        ext: ext.slice(1).toUpperCase(),
        sizeBytes: stat.size,
        isVideo: VIDEO_EXTS.has(ext),
        mediaUrl: ctx.fs.toMediaUrl(fullPath),
        modifiedMs: stat.mtimeMs,
      })
    }
    items.sort((a, b) => b.modifiedMs - a.modifiedMs)
    return items
  },
})

export const createDemoClip = createLocalFn({
  name: 'createDemoClip',
  input: z
    .object({
      fileName: z.string().default('示例音轨-C大调和弦.wav'),
    })
    .default({}),
  permissions: ['fs:workspace', 'tool:ffmpeg'],
  runtimes: { ffmpeg: 'system' },
  webFallback: 'desktop-required',
  handler: async ({ input, ctx }) => {
    const outPath = ctx.fs.resolvePath(input.fileName)
    ctx.emitProgress(15, '正在生成 5 秒示例立体声音轨...')
    await ctx.tools.ffmpeg.run(
      [
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=261.63:duration=5',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=329.63:duration=5',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=392.00:duration=5',
        '-filter_complex',
        'amix=inputs=3:duration=longest:dropout_transition=0,volume=0.85,afade=t=in:ss=0:d=0.4,afade=t=out:st=4.3:d=0.7',
        '-c:a',
        'pcm_s16le',
        '-ac',
        '2',
        outPath,
      ],
      {
        durationSec: 5,
        onProgress: (pct) => ctx.emitProgress(pct, `生成示例音轨 ${pct}%`),
      },
    )
    const stat = fs.statSync(outPath)
    return {
      fileName: input.fileName,
      sizeBytes: stat.size,
      mediaUrl: ctx.fs.toMediaUrl(outPath),
      isVideo: false,
    }
  },
})

export const probeMedia = createLocalFn({
  name: 'probeMedia',
  input: z.object({
    fileName: z.string().min(1),
  }),
  permissions: ['fs:workspace', 'tool:ffmpeg'],
  runtimes: { ffmpeg: 'system' },
  webFallback: 'desktop-required',
  handler: async ({ input, ctx }) => {
    const srcPath = ctx.fs.resolvePath(input.fileName)
    const stat = fs.statSync(srcPath)
    const res = await ctx.tools.ffmpeg.run(['-i', srcPath, '-t', '0.02', '-f', 'null', '-'])
    const log = res.stderr

    let durationSec = 0
    const durMatch = log.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
    if (durMatch) {
      durationSec = Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
    }

    const bitrateMatch = log.match(/bitrate:\s*(\d+)\s*kb\/s/)
    const audioMatch = log.match(/Audio:\s*([^,\n]+),\s*(\d+)\s*Hz,\s*([^,\n]+)/)
    const videoMatch = log.match(/Video:\s*([^,\n]+).*?,\s*(\d{2,5}x\d{2,5})/)

    return {
      fileName: input.fileName,
      sizeBytes: stat.size,
      durationSec: Number(durationSec.toFixed(2)),
      bitrateKbps: bitrateMatch ? Number(bitrateMatch[1]) : null,
      audioCodec: audioMatch ? audioMatch[1]!.trim() : null,
      sampleRate: audioMatch ? `${audioMatch[2]} Hz` : null,
      channels: audioMatch ? audioMatch[3]!.trim() : null,
      videoCodec: videoMatch ? videoMatch[1]!.trim() : null,
      resolution: videoMatch ? (videoMatch[2] ?? null) : null,
      isVideo: Boolean(videoMatch),
    }
  },
})

export const processMedia = createLocalFn({
  name: 'processMedia',
  input: z.object({
    sourceFile: z.string().min(1),
    outputFormat: z.enum(['mp3', 'm4a', 'wav', 'mp4']),
    startSec: z.number().min(0).default(0),
    endSec: z.number().min(0).nullable().optional(),
    speed: z.number().min(0.5).max(2.0).default(1),
    volumeDb: z.number().min(-12).max(12).default(0),
    outputName: z.string().optional(),
  }),
  permissions: ['fs:workspace', 'tool:ffmpeg'],
  runtimes: { ffmpeg: 'system' },
  webFallback: 'desktop-required',
  handler: async ({ input, ctx }) => {
    const srcPath = ctx.fs.resolvePath(input.sourceFile)
    const parsed = path.parse(input.sourceFile)
    const safeOut =
      input.outputName?.trim() || `${parsed.name}-导出.${input.outputFormat}`
    const outPath = ctx.fs.resolvePath(safeOut)

    ctx.emitProgress(8, '准备参数与音视频管线...')

    const args: string[] = []
    if (input.startSec > 0) {
      args.push('-ss', String(input.startSec))
    }
    if (input.endSec && input.endSec > input.startSec) {
      args.push('-t', String(Number((input.endSec - input.startSec).toFixed(3))))
    }

    const probe = await ctx.tools.ffmpeg.run(['-i', srcPath, '-t', '0.02', '-f', 'null', '-'])
    const hasVideo = /Stream #.*Video:/.test(probe.stderr)

    args.push('-i', srcPath)

    const aFilters: string[] = []
    if (Math.abs(input.speed - 1) > 0.01) {
      aFilters.push(`atempo=${input.speed.toFixed(2)}`)
    }
    if (Math.abs(input.volumeDb) > 0.1) {
      aFilters.push(`volume=${input.volumeDb.toFixed(1)}dB`)
    }

    if (input.outputFormat === 'mp4' && !hasVideo) {
      // Generate clean visual waveform backdrop for audio -> MP4 export
      args.push(
        '-f',
        'lavfi',
        '-i',
        'color=c=#0f172a:s=1280x720:r=30',
        '-shortest',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
      )
      if (aFilters.length > 0) args.push('-af', aFilters.join(','))
      args.push('-c:a', 'aac', '-b:a', '192k', outPath)
    } else if (input.outputFormat === 'mp4') {
      if (Math.abs(input.speed - 1) > 0.01) {
        args.push('-vf', `setpts=${(1 / input.speed).toFixed(4)}*PTS`)
      }
      if (aFilters.length > 0) args.push('-af', aFilters.join(','))
      args.push('-c:v', 'libx264', '-preset', 'fast', '-c:a', 'aac', '-b:a', '192k', outPath)
    } else {
      args.push('-vn')
      if (aFilters.length > 0) args.push('-af', aFilters.join(','))
      if (input.outputFormat === 'mp3') {
        args.push('-c:a', 'libmp3lame', '-b:a', '192k')
      } else if (input.outputFormat === 'm4a') {
        args.push('-c:a', 'aac', '-b:a', '192k')
      } else {
        args.push('-c:a', 'pcm_s16le')
      }
      args.push(outPath)
    }

    await ctx.tools.ffmpeg.run(args, {
      durationSec: input.endSec && input.endSec > input.startSec ? input.endSec - input.startSec : 5,
      onProgress: (pct) => ctx.emitProgress(pct, `正在导出 ${safeOut} (${pct}%)`),
    })

    const stat = fs.statSync(outPath)
    return {
      fileName: safeOut,
      sizeBytes: stat.size,
      mediaUrl: ctx.fs.toMediaUrl(outPath),
      isVideo: input.outputFormat === 'mp4',
    }
  },
})

export const deleteWorkspaceMedia = createLocalFn({
  name: 'deleteWorkspaceMedia',
  input: z.object({
    fileName: z.string().min(1),
  }),
  permissions: ['fs:workspace'],
  webFallback: 'desktop-required',
  handler: async ({ input, ctx }) => {
    const resolved = ctx.fs.resolvePath(input.fileName)
    if (fs.existsSync(resolved)) {
      fs.rmSync(resolved, { force: true })
    }
    return { ok: true }
  },
})

// Preserved platform test & smoke entrypoints (do not rename or break signatures)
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
      ['-f', 'lavfi', '-i', `sine=frequency=${input.frequency}:duration=0.5`, outPath],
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
