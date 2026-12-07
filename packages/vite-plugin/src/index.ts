import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import * as esbuild from 'esbuild'
import ts from 'typescript'
import {
  AppManifestSchema,
  type AppManifest,
  type FileManifest,
  type LocalFnEntry,
  type Permission,
  type RuntimeRequirements,
} from '@okaybase/protocol'
import { sha256Hex } from '@okaybase/protocol/crypto'
import type { Plugin, ResolvedConfig } from 'vite'

export interface OkaybasePluginOptions {
  target?: 'web' | 'desktop'
  localDir?: string
  configFile?: string
  outDirOkpkg?: string
}

/**
 * Strips `handler` properties from `createLocalFn({ ... })` calls and removes `node:*` imports
 * so renderer/browser bundles never include local handler bodies or Node built-ins.
 */
export function stripLocalHandlersForUi(sourceCode: string, fileName = 'local.ts'): string {
  const sourceFile = ts.createSourceFile(fileName, sourceCode, ts.ScriptTarget.ES2022, true)
  let changed = false

  const transformer: ts.TransformerFactory<ts.SourceFile> = (context) => {
    const visit = (node: ts.Node): ts.Node | undefined => {
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        node.moduleSpecifier.text.startsWith('node:')
      ) {
        changed = true
        return undefined
      }

      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'createLocalFn' &&
        node.arguments.length >= 1 &&
        ts.isObjectLiteralExpression(node.arguments[0]!)
      ) {
        const obj = node.arguments[0]!
        const filteredProps = obj.properties.filter((prop) => {
          if (
            (ts.isPropertyAssignment(prop) || ts.isMethodDeclaration(prop)) &&
            ts.isIdentifier(prop.name) &&
            prop.name.text === 'handler'
          ) {
            changed = true
            return false
          }
          return true
        })
        if (filteredProps.length !== obj.properties.length) {
          const updatedObj = ts.factory.updateObjectLiteralExpression(obj, filteredProps)
          return ts.factory.updateCallExpression(
            node,
            node.expression,
            node.typeArguments,
            [updatedObj, ...node.arguments.slice(1)],
          )
        }
      }

      return ts.visitEachChild(node, visit, context)
    }

    return (sf) => ts.visitNode(sf, visit) as ts.SourceFile
  }

  const result = ts.transform(sourceFile, [transformer])
  if (!changed) {
    result.dispose()
    return sourceCode
  }
  const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed })
  const output = printer.printFile(result.transformed[0]!)
  result.dispose()
  return output
}

function collectFilesRecursively(dir: string, baseRel = ''): string[] {
  if (!fs.existsSync(dir)) return []
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    const rel = baseRel ? `${baseRel}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursively(full, rel))
    } else if (entry.isFile()) {
      out.push(rel)
    }
  }
  return out
}

async function loadAppConfig(root: string, explicitConfigPath?: string): Promise<Record<string, unknown>> {
  const candidates = explicitConfigPath
    ? [path.resolve(root, explicitConfigPath)]
    : [
        path.join(root, 'okaybase.config.ts'),
        path.join(root, 'okaybase.config.mts'),
        path.join(root, 'okaybase.config.js'),
        path.join(root, 'okaybase.config.json'),
      ]

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue
    if (candidate.endsWith('.json')) {
      return JSON.parse(fs.readFileSync(candidate, 'utf8')) as Record<string, unknown>
    }
    const tmpOut = path.join(root, '.vite', `okaybase-config-${Date.now()}.mjs`)
    fs.mkdirSync(path.dirname(tmpOut), { recursive: true })
    await esbuild.build({
      entryPoints: [candidate],
      outfile: tmpOut,
      bundle: true,
      format: 'esm',
      platform: 'node',
      logLevel: 'silent',
    })
    try {
      const mod = (await import(pathToFileURL(tmpOut).href)) as { default?: Record<string, unknown> }
      return mod.default ?? {}
    } finally {
      fs.rmSync(tmpOut, { force: true })
    }
  }

  // Fallback to package.json name/version
  const pkgPath = path.join(root, 'package.json')
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      name?: string
      version?: string
      description?: string
    }
    const appId = (pkg.name ?? 'okay-app').replace(/^@[^/]+\//, '').replace(/[^a-z0-9-]/gi, '-').toLowerCase()
    return {
      appId,
      name: pkg.name ?? appId,
      version: pkg.version ?? '0.1.0',
      description: pkg.description ?? '',
    }
  }
  return { appId: 'okay-app', name: 'Okay App', version: '0.1.0' }
}

export async function buildOkpkgLocalAndManifests(opts: {
  root: string
  outDirOkpkg: string
  localDir: string
  configFile?: string
}): Promise<{ manifest: AppManifest; fileManifest: FileManifest }> {
  const config = await loadAppConfig(opts.root, opts.configFile)
  const localRoot = path.resolve(opts.root, opts.localDir)
  const localFiles = collectFilesRecursively(localRoot).filter((f) =>
    /\.(ts|tsx|mts|js|mjs)$/.test(f),
  )

  const localOutFile = path.join(opts.outDirOkpkg, 'local', 'handlers.mjs')
  fs.mkdirSync(path.dirname(localOutFile), { recursive: true })

  const localFns: LocalFnEntry[] = []
  const mergedPermissions = new Set<Permission>(
    Array.isArray(config.permissions) ? (config.permissions as Permission[]) : [],
  )
  const mergedRuntimes: RuntimeRequirements = {
    ...((config.runtimes as RuntimeRequirements | undefined) ?? {}),
  }

  if (localFiles.length > 0) {
    const virtualEntry = localFiles
      .map((rel) => {
        const abs = path.join(localRoot, rel)
        return `export * from ${JSON.stringify(abs)};`
      })
      .join('\n')

    await esbuild.build({
      stdin: {
        contents: virtualEntry,
        resolveDir: opts.root,
        loader: 'ts',
      },
      outfile: localOutFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      external: ['node:*'],
      logLevel: 'silent',
    })

    const mod = (await import(`${pathToFileURL(localOutFile).href}?t=${Date.now()}`)) as Record<
      string,
      { __okayLocalMeta?: LocalFnEntry }
    >
    for (const exported of Object.values(mod)) {
      if (
        exported &&
        (typeof exported === 'object' || typeof exported === 'function') &&
        exported.__okayLocalMeta
      ) {
        const meta = exported.__okayLocalMeta
        localFns.push(meta)
        for (const p of meta.permissions ?? []) mergedPermissions.add(p)
        if (meta.runtimes?.ffmpeg) mergedRuntimes.ffmpeg = meta.runtimes.ffmpeg
        if (meta.runtimes?.python) mergedRuntimes.python = meta.runtimes.python
        if (meta.runtimes?.uv) mergedRuntimes.uv = meta.runtimes.uv
        if (meta.runtimes?.pythonPackages) {
          mergedRuntimes.pythonPackages = Array.from(
            new Set([
              ...(mergedRuntimes.pythonPackages ?? []),
              ...meta.runtimes.pythonPackages,
            ]),
          )
        }
      }
    }
  } else {
    fs.writeFileSync(localOutFile, 'export {}\n', 'utf8')
  }

  const manifest = AppManifestSchema.parse({
    schemaVersion: 1,
    appId: config.appId,
    name: config.name,
    version: config.version,
    description: config.description ?? '',
    tagline: config.tagline,
    category: config.category,
    accentColor: config.accentColor,
    features: config.features,
    screenshots: config.screenshots,
    releaseNotes: config.releaseNotes,
    homepageUrl: config.homepageUrl,
    author: config.author,
    entryUi: 'ui/index.html',
    entryLocal: 'local/handlers.mjs',
    permissions: Array.from(mergedPermissions),
    runtimes: mergedRuntimes,
    localFns,
  })

  fs.writeFileSync(
    path.join(opts.outDirOkpkg, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8',
  )

  const fileManifest: FileManifest = { files: {} }
  const allRelFiles = collectFilesRecursively(opts.outDirOkpkg).filter(
    (f) => f !== 'manifest.json' && f !== 'files.json',
  )
  for (const rel of allRelFiles) {
    const abs = path.join(opts.outDirOkpkg, rel)
    const buf = fs.readFileSync(abs)
    fileManifest.files[rel] = {
      sha256: sha256Hex(buf),
      size: buf.length,
    }
  }

  fs.writeFileSync(
    path.join(opts.outDirOkpkg, 'files.json'),
    JSON.stringify(fileManifest, null, 2),
    'utf8',
  )

  return { manifest, fileManifest }
}

export function okaybasePlugin(options: OkaybasePluginOptions = {}): Plugin {
  const target =
    options.target ?? (process.env.OKAYBASE_TARGET === 'desktop' ? 'desktop' : 'web')
  const localDir = options.localDir ?? 'src/local'
  let resolvedConfig: ResolvedConfig

  return {
    name: 'okaybase-unified-plugin',
    enforce: 'pre',

    config() {
      if (target === 'desktop') {
        const okpkgOut = options.outDirOkpkg ?? 'dist-okpkg'
        return {
          base: './',
          build: {
            outDir: `${okpkgOut}/ui`,
            emptyOutDir: true,
          },
        }
      }
      return {
        build: {
          outDir: 'dist-web',
          emptyOutDir: true,
        },
      }
    },

    configResolved(config) {
      resolvedConfig = config
    },

    transform(code, id) {
      if (!code.includes('createLocalFn')) return null
      const normalizedId = id.replace(/\\/g, '/')
      const normalizedLocal = localDir.replace(/\\/g, '/').replace(/^\.\//, '')
      if (normalizedId.includes(`/${normalizedLocal}/`) || /\.(ts|tsx|mts|js|mjs)$/.test(id)) {
        const stripped = stripLocalHandlersForUi(code, id)
        if (stripped !== code) {
          return { code: stripped, map: null }
        }
      }
      return null
    },

    async closeBundle() {
      if (target !== 'desktop' || resolvedConfig.command !== 'build') return
      const outDirOkpkg = path.resolve(resolvedConfig.root, options.outDirOkpkg ?? 'dist-okpkg')
      await buildOkpkgLocalAndManifests({
        root: resolvedConfig.root,
        outDirOkpkg,
        localDir,
        configFile: options.configFile,
      })
    },
  }
}
