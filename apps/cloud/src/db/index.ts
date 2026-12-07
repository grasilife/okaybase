import fs from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite'
import { drizzle as drizzlePostgres, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema.js'

export type CloudDb = PgliteDatabase<typeof schema> | PostgresJsDatabase<typeof schema>

export interface CloudDatabaseHandle {
  db: CloudDb
  execRaw: (sql: string) => Promise<void>
  close: () => Promise<void>
}

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'developer',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'web',
  device_id TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS desktop_auth_codes (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  state TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS credit_accounts (
  user_id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0,
  reserved INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_reservations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS usage_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL,
  completion_tokens INTEGER NOT NULL,
  credits_charged INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stripe_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS apps (
  app_id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  listing_type TEXT NOT NULL DEFAULT 'okaybase',
  trust TEXT NOT NULL DEFAULT 'community',
  latest_version TEXT NOT NULL,
  permissions JSONB NOT NULL,
  runtimes JSONB NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE apps ADD COLUMN IF NOT EXISTS listing_type TEXT NOT NULL DEFAULT 'okaybase';
ALTER TABLE apps ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS app_reviews (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  rating INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_versions (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  version TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'stable',
  envelope JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS app_versions_app_ver_idx ON app_versions (app_id, version);

CREATE TABLE IF NOT EXISTS revocations (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  version TEXT,
  reason TEXT NOT NULL DEFAULT 'security',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sync_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  data JSONB NOT NULL,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS sync_records_unique_idx ON sync_records (user_id, app_id, table_name, record_id);

CREATE TABLE IF NOT EXISTS sync_log (
  "offset" SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  op TEXT NOT NULL,
  payload JSONB NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_applied_mutations (
  id TEXT PRIMARY KEY,
  mutation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE sync_applied_mutations ADD COLUMN IF NOT EXISTS id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS sync_applied_mutations_user_mut_idx ON sync_applied_mutations (user_id, mutation_id);
`

export async function openCloudDatabase(opts?: {
  databaseUrl?: string
  pgliteDir?: string
}): Promise<CloudDatabaseHandle> {
  if (opts?.databaseUrl) {
    const client = postgres(opts.databaseUrl, { max: 10 })
    const db = drizzlePostgres(client, { schema })
    await client.unsafe(MIGRATION_SQL)
    return {
      db,
      execRaw: async (sql) => {
        await client.unsafe(sql)
      },
      close: async () => {
        await client.end()
      },
    }
  }

  let pg: PGlite
  if (opts?.pgliteDir && opts.pgliteDir !== 'memory://') {
    fs.mkdirSync(opts.pgliteDir, { recursive: true })
    pg = new PGlite(opts.pgliteDir)
  } else {
    pg = new PGlite()
  }
  await pg.waitReady
  await pg.exec(MIGRATION_SQL)

  const db = drizzlePglite(pg, { schema })
  return {
    db,
    execRaw: async (sql) => {
      await pg.exec(sql)
    },
    close: async () => {
      await pg.close()
    },
  }
}
