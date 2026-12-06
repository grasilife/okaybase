import { spawnSync } from 'node:child_process'
import path from 'node:path'
import {
  buildApp,
  initApp,
  packStandalone,
  publishPackage,
  verifyPackage,
} from './commands.js'

export * from './commands.js'

function parseArgs(argv: string[]): { cmd: string; positionals: string[]; flags: Record<string, string> } {
  const [cmd = 'help', ...rest] = argv
  const positionals: string[] = []
  const flags: Record<string, string> = {}
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!
    if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const next = rest[i + 1]
      if (next && !next.startsWith('--')) {
        flags[key] = next
        i++
      } else {
        flags[key] = 'true'
      }
    } else {
      positionals.push(arg)
    }
  }
  return { cmd, positionals, flags }
}

export async function runCli(argv: string[]): Promise<number> {
  const { cmd, positionals, flags } = parseArgs(argv)
  try {
    switch (cmd) {
      case 'init': {
        const targetDir = positionals[0] ?? '.'
        initApp({ targetDir, appId: flags.id, name: flags.name })
        console.log(`Initialized OkayBase app in ${path.resolve(targetDir)}`)
        return 0
      }
      case 'dev': {
        const projectDir = path.resolve(positionals[0] ?? '.')
        const res = spawnSync('pnpm', ['exec', 'vite'], {
          cwd: projectDir,
          stdio: 'inherit',
          env: { ...process.env, OKAYBASE_TARGET: flags.target ?? 'web' },
        })
        return res.status ?? 0
      }
      case 'build': {
        const projectDir = path.resolve(positionals[0] ?? '.')
        const target = (flags.target as 'web' | 'desktop' | 'all' | undefined) ?? 'all'
        buildApp({ projectDir, target })
        console.log(`Built ${target} artifacts in ${projectDir}`)
        return 0
      }
      case 'publish': {
        const pkgDir = flags.dir ?? path.resolve(positionals[0] ?? 'dist-okpkg')
        const registryUrl = flags.registry ?? process.env.OKAYBASE_REGISTRY ?? 'http://127.0.0.1:4100'
        const token = flags.token ?? process.env.OKAYBASE_TOKEN ?? ''
        if (!token) throw new Error('Missing --token or OKAYBASE_TOKEN')
        const res = await publishPackage({
          pkgDir,
          registryUrl,
          token,
          channel: (flags.channel as 'stable' | 'beta' | 'alpha' | undefined) ?? 'stable',
        })
        console.log(JSON.stringify(res, null, 2))
        return 0
      }
      case 'verify': {
        const appId = positionals[0]
        if (!appId) throw new Error('Usage: okaybase verify <appId> --registry <url>')
        const registryUrl = flags.registry ?? process.env.OKAYBASE_REGISTRY ?? 'http://127.0.0.1:4100'
        const res = await verifyPackage({ appId, registryUrl })
        console.log(JSON.stringify(res, null, 2))
        return 0
      }
      case 'pack-standalone': {
        const pkgDir = flags.pkg ?? 'dist-okpkg'
        const templateDir = flags.template ?? ''
        const outDir = flags.out ?? 'dist-standalone'
        if (!templateDir) throw new Error('Missing --template <prebuilt-shell-dir>')
        const res = packStandalone({ pkgDir, templateDir, outDir })
        console.log(JSON.stringify(res, null, 2))
        return 0
      }
      default: {
        console.log(
          [
            'okaybase CLI',
            '  init <dir> [--id <appId>] [--name <name>]',
            '  dev [dir]',
            '  build [dir] [--target web|desktop|all]',
            '  publish [--dir dist-okpkg] [--registry url] --token <token>',
            '  verify <appId> [--registry url]',
            '  pack-standalone --pkg <dir> --template <dir> --out <dir>',
          ].join('\n'),
        )
        return 0
      }
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    return 1
  }
}
