export interface PlatformInstallerSpec {
  kind: 'dmg' | 'zip' | 'pkg' | 'exe' | 'msi' | 'cli' | 'webpage'
  url: string
  installCommand?: string
  sizeLabel?: string
  bundleName?: string
  cliBin?: string
}

export interface WebCatalogApp {
  appId: string
  name: string
  description: string
  listingType: 'okaybase' | 'external'
  tagline?: string
  category?: 'agents' | 'create' | 'develop' | 'utilities'
  accentColor?: string
  features?: string[]
  author?: string
  homepageUrl?: string
  releaseNotes?: string
  screenshots?: string[]
  platforms?: {
    macos?: PlatformInstallerSpec
    windows?: PlatformInstallerSpec
  }
  ratingAvg?: number
  ratingCount?: number
  downloadsCount?: number
  latestVersion: string
  trust: string
}

export interface ReviewItem {
  id: string
  authorName: string
  rating: number
  title: string
  body: string
  createdAt: string
}

export interface AuthSession {
  token: string
  user: {
    id: string
    email: string
    name: string
    role?: string
  }
}

export const CLOUD_URL = 'http://127.0.0.1:4100'

export function resolveCloudAsset(src: string): string {
  if (/^https?:\/\//i.test(src)) return src
  return `${CLOUD_URL}${src.startsWith('/') ? src : `/${src}`}`
}
