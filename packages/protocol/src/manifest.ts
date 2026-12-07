import { z } from 'zod'

export const AppIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/, 'App ID must be lowercase alphanumeric + hyphens (3-64 chars)')

export const SemverSchema = z
  .string()
  .regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, 'Version must follow semver (e.g. 1.0.0)')

export const PermissionSchema = z.enum([
  'fs:workspace',
  'fs:read',
  'fs:write',
  'ai:chat',
  'ai:embed',
  'ai:media',
  'tool:ffmpeg',
  'tool:python',
  'tool:mcp',
  'db:sync',
  'db:local',
  'net:fetch',
])
export type Permission = z.infer<typeof PermissionSchema>

export const RuntimeReqSchema = z
  .object({
    python: z.string().min(1).optional(),
    ffmpeg: z.string().min(1).optional(),
    uv: z.string().min(1).optional(),
    pythonPackages: z.array(z.string().min(1)).optional(),
  })
  .default({})
export type RuntimeRequirements = z.infer<typeof RuntimeReqSchema>

export const TrustTierSchema = z.enum(['official', 'verified', 'community', 'local-dev'])
export type TrustTier = z.infer<typeof TrustTierSchema>

export const WebFallbackSchema = z.enum(['desktop-required', 'cloud', 'browser'])
export type WebFallback = z.infer<typeof WebFallbackSchema>

export const LocalFnEntrySchema = z.object({
  name: z.string().min(1),
  permissions: z.array(PermissionSchema).default([]),
  runtimes: RuntimeReqSchema.optional(),
  webFallback: WebFallbackSchema.default('desktop-required'),
})
export type LocalFnEntry = z.infer<typeof LocalFnEntrySchema>

export const AppCategorySchema = z.enum(['create', 'develop', 'agents', 'utilities'])
export type AppCategory = z.infer<typeof AppCategorySchema>

export const ListingTypeSchema = z.enum(['okaybase', 'external'])
export type ListingType = z.infer<typeof ListingTypeSchema>

export const PlatformInstallerSchema = z.object({
  kind: z.enum(['dmg', 'zip', 'pkg', 'exe', 'msi', 'cli', 'webpage']),
  url: z.string().url(),
  installCommand: z.string().optional(),
  sha256: z.string().optional(),
  sizeLabel: z.string().optional(),
  minOs: z.string().optional(),
  bundleName: z.string().optional(),
  cliBin: z.string().optional(),
})
export type PlatformInstaller = z.infer<typeof PlatformInstallerSchema>

export const AppPlatformsSchema = z.object({
  macos: PlatformInstallerSchema.optional(),
  windows: PlatformInstallerSchema.optional(),
})
export type AppPlatforms = z.infer<typeof AppPlatformsSchema>

export const AppReviewSchema = z.object({
  id: z.string(),
  appId: z.string(),
  userId: z.string(),
  authorName: z.string(),
  rating: z.number().int().min(1).max(5),
  title: z.string(),
  body: z.string(),
  createdAt: z.string(),
})
export type AppReview = z.infer<typeof AppReviewSchema>

export const AppManifestSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  appId: AppIdSchema,
  name: z.string().min(1).max(80),
  version: SemverSchema,
  description: z.string().max(1000).default(''),
  tagline: z.string().max(160).optional(),
  category: AppCategorySchema.optional(),
  accentColor: z.string().max(32).optional(),
  features: z.array(z.string().max(160)).optional(),
  screenshots: z.array(z.string()).optional(),
  releaseNotes: z.string().max(1000).optional(),
  homepageUrl: z.string().optional(),
  entryUi: z.string().min(1).default('ui/index.html'),
  entryLocal: z.string().min(1).default('local/handlers.mjs'),
  permissions: z.array(PermissionSchema).default([]),
  runtimes: RuntimeReqSchema.default({}),
  localFns: z.array(LocalFnEntrySchema).default([]),
  icon: z.string().optional(),
  author: z.string().optional(),
})
export type AppManifest = z.infer<typeof AppManifestSchema>

export const FileEntrySchema = z.object({
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  size: z.number().int().nonnegative(),
  contentType: z.string().optional(),
})
export type FileEntry = z.infer<typeof FileEntrySchema>

export const FileManifestSchema = z.object({
  files: z.record(z.string().min(1), FileEntrySchema),
})
export type FileManifest = z.infer<typeof FileManifestSchema>

export const SignedPayloadSchema = z.object({
  manifest: AppManifestSchema,
  fileManifest: FileManifestSchema,
  trust: TrustTierSchema,
  publishedAt: z.string().min(1),
  publisherId: z.string().min(1),
})
export type SignedPackagePayload = z.infer<typeof SignedPayloadSchema>

export const SignedEnvelopeSchema = z.object({
  algorithm: z.literal('Ed25519'),
  keyId: z.string().min(1),
  payload: z.unknown(),
  signature: z.string().min(1),
})
export type SignedEnvelope<T = unknown> = {
  algorithm: 'Ed25519'
  keyId: string
  payload?: T
  signature: string
}

export const CatalogEntrySchema = z.object({
  appId: AppIdSchema,
  name: z.string().min(1),
  description: z.string().default(''),
  listingType: ListingTypeSchema.default('okaybase'),
  tagline: z.string().optional(),
  category: AppCategorySchema.optional(),
  accentColor: z.string().optional(),
  features: z.array(z.string()).optional(),
  author: z.string().optional(),
  homepageUrl: z.string().optional(),
  releaseNotes: z.string().optional(),
  screenshots: z.array(z.string()).default([]),
  platforms: AppPlatformsSchema.optional(),
  ratingAvg: z.number().default(4.9),
  ratingCount: z.number().int().default(0),
  downloadsCount: z.number().int().default(0),
  featuredRank: z.number().int().optional(),
  latestVersion: SemverSchema,
  trust: TrustTierSchema,
  permissions: z.array(PermissionSchema),
  runtimes: RuntimeReqSchema,
  updatedAt: z.string(),
})
export type CatalogEntry = z.infer<typeof CatalogEntrySchema>

export const RevocationListSchema = z.object({
  issuedAt: z.string().min(1),
  revokedAppIds: z.array(AppIdSchema).default([]),
  revokedVersions: z
    .array(
      z.object({
        appId: AppIdSchema,
        version: SemverSchema,
        reason: z.string().optional(),
      }),
    )
    .default([]),
})
export type RevocationList = z.infer<typeof RevocationListSchema>
