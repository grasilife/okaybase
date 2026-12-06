# OkayBase — Unified Server + Web + Desktop AI Client Base

**Vercel unified Server + Web. OkayBase unifies Server + Web + Desktop Local Runtime in a single TypeScript codebase.**

Developers work on **one computer (Mac or Windows)**, write one TypeScript project, run `okaybase build` & `okaybase publish` once, and ship to:
- **Web** (zero-install acquisition, sharing, and cloud execution)
- **Desktop Host** (cross-platform `.okpkg` bundles with differential file-level OTA, Ed25519 verification, CRL revocation, isolated sandbox windows, managed FFmpeg + `uv` Python venvs, AI Gateway + BYOK circuit breaker, and unified Postgres/PGlite data sync)

## Monorepo Architecture

| Package / App | Responsibility |
| --- | --- |
| `packages/protocol` | Shared Zod schemas (`manifest`, `rpc`, `ai`, `sync`), `OkayError`, canonical JSON, and Ed25519 crypto (`@okaybase/protocol/crypto`). |
| `packages/runtime-core` | Platform-independent TS local runtime: `CasStore`, `PermissionEngine` (symlink-safe workspace containment), `AuditLogger`, `PackageManager` (Ed25519 verify, CRL, diff OTA, rollback), `ToolchainManager` (FFmpeg + `uv` Python venvs), `AiProxy` (Gateway + BYOK + spend caps), `LocalSyncDb` (PGlite), `LocalMcpServer`. |
| `packages/sdk` | Developer SDK (`createLocalFn`, `createServerFn`, `createSyncClient`, `defineOkayApp`, deep-link helpers). |
| `packages/vite-plugin` | AST transformer stripping `handler` & `node:*` imports from Web builds while bundling `local/handlers.mjs`, `manifest.json`, and `files.json` into `dist-okpkg/`. |
| `packages/cli` | `okaybase` CLI: `init`, `dev`, `build`, `publish`, `verify`, `pack-standalone`. |
| `packages/create-app` | Starter template for unified Web + Desktop apps. |
| `apps/cloud` | Bun/Hono + Drizzle + PGlite/Neon Postgres + R2/LocalBlobStore backend: Auth (Web + RFC 8252 desktop loopback), Registry dedupe upload & Ed25519 signing, Streaming AI Gateway with credit reservations, Idempotent Stripe webhook, Sync shapes/mutations. |
| `apps/host` | Unified Electron Host (`main.ts` + `utilityProcess` `runtime-worker.ts` + `okayapp://` & `okayapp-media://` Range streaming + `safeStorage` secrets + 4-tab React Host Console). |
| `apps/demo-app` | Reference `media-ai-studio` app executing real FFmpeg, real isolated `uv` Python, streaming AI, and cross-client Postgres sync from one codebase. |

## Quickstart

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
```

### Start Cloud Control Plane (Bun)

```bash
pnpm --filter @okaybase/cloud start
# Listening on http://127.0.0.1:4100
```

### Build & Publish Unified App

```bash
pnpm --filter @okaybase/demo-app build
node packages/cli/bin/okaybase.mjs publish \
  --dir apps/demo-app/dist-okpkg \
  --registry http://127.0.0.1:4100 \
  --token <ACCESS_TOKEN>
```

### Run Electron Host & Live Smoke Test

```bash
pnpm --filter @okaybase/host smoke
```
