import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('developer'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  kind: text('kind').notNull().default('web'), // 'web' | 'desktop_refresh'
  deviceId: text('device_id'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

export const desktopAuthCodes = pgTable('desktop_auth_codes', {
  code: text('code').primaryKey(),
  userId: text('user_id').notNull(),
  state: text('state').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  used: boolean('used').notNull().default(false),
})

export const creditAccounts = pgTable('credit_accounts', {
  userId: text('user_id').primaryKey(),
  balance: integer('balance').notNull().default(0),
  reserved: integer('reserved').notNull().default(0),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
})

export const creditReservations = pgTable('credit_reservations', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'settled' | 'released'
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

export const creditLedger = pgTable('credit_ledger', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  delta: integer('delta').notNull(),
  reason: text('reason').notNull(),
  refId: text('ref_id'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

export const usageEvents = pgTable('usage_events', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  appId: text('app_id').notNull(),
  model: text('model').notNull(),
  promptTokens: integer('prompt_tokens').notNull(),
  completionTokens: integer('completion_tokens').notNull(),
  creditsCharged: integer('credits_charged').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

export const stripeEvents = pgTable('stripe_events', {
  eventId: text('event_id').primaryKey(),
  eventType: text('event_type').notNull(),
  processedAt: timestamp('processed_at').notNull().defaultNow(),
})

export const apps = pgTable('apps', {
  appId: text('app_id').primaryKey(),
  ownerUserId: text('owner_user_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  listingType: text('listing_type').notNull().default('okaybase'),
  trust: text('trust').notNull().default('community'),
  latestVersion: text('latest_version').notNull(),
  permissions: jsonb('permissions').$type<string[]>().notNull(),
  runtimes: jsonb('runtimes').$type<Record<string, unknown>>().notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
})

export const appReviews = pgTable('app_reviews', {
  id: text('id').primaryKey(),
  appId: text('app_id').notNull(),
  userId: text('user_id').notNull(),
  authorName: text('author_name').notNull(),
  rating: integer('rating').notNull(),
  title: text('title').notNull().default(''),
  body: text('body').notNull().default(''),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

export const appVersions = pgTable(
  'app_versions',
  {
    id: text('id').primaryKey(),
    appId: text('app_id').notNull(),
    version: text('version').notNull(),
    channel: text('channel').notNull().default('stable'),
    envelope: jsonb('envelope').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    appVersionIdx: uniqueIndex('app_versions_app_ver_idx').on(table.appId, table.version),
  }),
)

export const revocations = pgTable('revocations', {
  id: text('id').primaryKey(),
  appId: text('app_id').notNull(),
  version: text('version'),
  reason: text('reason').notNull().default('security'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

export const syncRecords = pgTable(
  'sync_records',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    appId: text('app_id').notNull(),
    tableName: text('table_name').notNull(),
    recordId: text('record_id').notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    deleted: boolean('deleted').notNull().default(false),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    recordUniqueIdx: uniqueIndex('sync_records_unique_idx').on(
      table.userId,
      table.appId,
      table.tableName,
      table.recordId,
    ),
  }),
)

export const syncLog = pgTable('sync_log', {
  offset: serial('offset').primaryKey(),
  userId: text('user_id').notNull(),
  appId: text('app_id').notNull(),
  tableName: text('table_name').notNull(),
  recordId: text('record_id').notNull(),
  op: text('op').notNull(), // 'upsert' | 'delete'
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const syncAppliedMutations = pgTable(
  'sync_applied_mutations',
  {
    id: text('id').primaryKey(),
    mutationId: text('mutation_id').notNull(),
    userId: text('user_id').notNull(),
    appId: text('app_id').notNull(),
    appliedAt: timestamp('applied_at').notNull().defaultNow(),
  },
  (table) => ({
    userMutationIdx: uniqueIndex('sync_applied_mutations_user_mut_idx').on(
      table.userId,
      table.mutationId,
    ),
  }),
)
