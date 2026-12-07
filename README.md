# OkayBase — Unified Server + Web + Desktop AI App Store & Runtime

**Write once in TypeScript. Ship simultaneously to Web, Cloud, and native Desktop apps.**

OkayBase unifies **Server + Web + Desktop Local Runtime** into a single monorepo architecture alongside a macOS-native App Store client (`@okaybase/host`), a hybrid distribution registry (`@okaybase/cloud`), an official web portal (`@okaybase/web`), and cross-platform `.okpkg` app runtimes.

<p align="center">
  <img src="docs/screenshots/store-explore.png" alt="OkayBase App Store Explore" width="49%" />
  <img src="docs/screenshots/store-detail.png" alt="OkayBase App Store Detail View" width="49%" />
</p>

## Highlights

- **macOS App Store Desktop Experience (`apps/host`)**: Built with Electron + React featuring 7 curated tabs (`探索`, `创作`, `工作`, `AI 智能`, `开发`, `类别`, `更新`), editorial hero carousels, Style A/B app lists, live local app detection, Floating Liquid Glass detail bars, reviews, and self-service listings.
- **Direct `/Applications/*.app` Installation**: Installs both native OkayBase `.okpkg` apps and mainstream external macOS software (auto-extracting `.dmg`/`.zip` bundles, ad-hoc `codesign` signing, and registering Dock-launchable `.app` bundles directly into `/Applications` or `~/Applications`).
- **Hybrid 22-App Catalog (`apps/cloud`)**: Ships 2 native OkayBase studio apps (`Media AI Studio`, `PyAgent Studio`) plus 20 seeded external AI & developer tools (Claude, Claude Code, OpenAI Codex, Cursor, Windsurf, Ollama, ChatGPT, Visual Studio Code, and more) with authentication (Web + RFC 8252 desktop loopback), Ed25519 manifest signing, credit ledger, AI streaming gateway, Stripe webhook idempotency, and bidirectional PGlite sync.
- **Official Portal Website (`apps/web`)**: Integrated store directory, authentication, billing/credits showcase, interactive developer documentation, and feature comparison portal running on `http://127.0.0.1:4120/`.
- **Production Desktop Runtime (`packages/runtime-core`)**: Content-addressed `.okpkg` bundle storage (`CasStore`), symlink-safe path permissions, differential file-level OTA updates & rollback, CRL revocation, managed FFmpeg + isolated `uv` Python virtualenvs, and local MCP server support.

## Monorepo Architecture

| Package / App | Responsibility |
| --- | --- |
| `packages/protocol` | Shared Zod schemas (`manifest`, `rpc`, `ai`, `sync`), `OkayError`, canonical JSON, and Ed25519 crypto helpers (`@okaybase/protocol/crypto`). |
| `packages/runtime-core` | Platform-independent TS runtime: `CasStore`, `PermissionEngine`, `AuditLogger`, `PackageManager` (Ed25519 verify, CRL, diff OTA, rollback), `ToolchainManager` (FFmpeg + `uv` Python venvs), `AiProxy`, `LocalSyncDb` (PGlite), `LocalMcpServer`. |
| `packages/sdk` | Developer SDK (`createLocalFn`, `createServerFn`, `createSyncClient`, `defineOkayApp`, deep-link helpers). |
| `packages/vite-plugin` | AST transformer stripping server handlers & `node:*` imports from Web builds while bundling `local/handlers.mjs`, `manifest.json`, and `files.json` into `dist-okpkg/`. |
| `packages/cli` | `okaybase` CLI (`init`, `dev`, `build`, `publish`, `verify`, `pack-standalone`). |
| `packages/create-app` | Starter template for unified Web + Desktop OkayBase applications. |
| `apps/cloud` | Bun/Hono + Drizzle + PGlite/Neon Postgres + R2/LocalBlobStore control plane (`http://127.0.0.1:4100`), registry catalog, Ed25519 signing, AI SSE gateway, payments, and sync. |
| `apps/host` | Desktop App Store & unified Electron host (`main.ts`, `utilityProcess` `runtime-worker.ts`, `native-installer.ts`, `external-installer.ts`, `okayapp://` & `okayapp-media://` protocols, and React Store UI). |
| `apps/web` | Official OkayBase website & documentation portal (`http://127.0.0.1:4120/`). |
| `apps/demo-app` | Reference `Media AI Studio` app executing local FFmpeg processing, AI streaming, and cross-client sync from one codebase. |
| `apps/py-notebook` | Reference `PyAgent Studio` app executing local Python scripts and data workflows via managed `uv` environments. |

## Quickstart

### Prerequisites

- Node.js `>= 22`
- `pnpm` (`12.16.1` via `packageManager`)
- [Bun](https://bun.sh/) (for `@okaybase/cloud`)

### Install, Build, Typecheck & Test

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
```

### Run Cloud Control Plane & Official Website

```bash
# Terminal 1: Start Cloud Control Plane (http://127.0.0.1:4100)
pnpm --filter @okaybase/cloud start

# Terminal 2: Start Official Website preview (http://127.0.0.1:4120)
pnpm --filter @okaybase/web preview
```

### Launch & Install Desktop App Store (macOS)

```bash
# Run in Electron dev mode
pnpm --filter @okaybase/host start

# Install OkayBase App Store.app directly to /Applications
pnpm --filter @okaybase/host install-store

# Run live Electron IPC smoke test
pnpm --filter @okaybase/host smoke
```

### Build & Publish a Unified `.okpkg` App

```bash
pnpm --filter @okaybase/demo-app build
node packages/cli/bin/okaybase.mjs publish \
  --dir apps/demo-app/dist-okpkg \
  --registry http://127.0.0.1:4100 \
  --token <ACCESS_TOKEN>
```

## License

[MIT](LICENSE) © 2026 Guoqiang Fu
