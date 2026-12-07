import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  OkayError,
  OkayErrorCode,
  type AppManifest,
  type Permission,
} from '@okaybase/protocol'

import { normalizeProfileId } from './sync-client.js'

export interface AppPermissionState {
  permissions: Permission[]
  workspaces: string[]
}

export type PermissionConfirmFn = (req: {
  appId: string
  appName: string
  permission: Permission
  reason?: string
}) => Promise<boolean>

interface PersistedPermissions {
  apps: Record<string, AppPermissionState>
}

export class PermissionEngine {
  private readonly rootDir: string
  private profileId: string
  private filePath: string
  private state: PersistedPermissions

  constructor(rootDir: string, profileId = 'guest') {
    this.rootDir = path.resolve(rootDir)
    this.profileId = normalizeProfileId(profileId)
    const stateDir = path.join(this.rootDir, 'profiles', this.profileId, 'state')
    fs.mkdirSync(stateDir, { recursive: true })
    this.filePath = path.join(stateDir, 'permissions.json')
    this.state = this.load()
  }

  getProfileId(): string {
    return this.profileId
  }

  setProfile(profileId = 'guest'): void {
    const next = normalizeProfileId(profileId)
    if (next === this.profileId) return
    this.profileId = next
    const stateDir = path.join(this.rootDir, 'profiles', this.profileId, 'state')
    fs.mkdirSync(stateDir, { recursive: true })
    this.filePath = path.join(stateDir, 'permissions.json')
    this.state = this.load()
  }

  private load(): PersistedPermissions {
    if (!fs.existsSync(this.filePath)) {
      return { apps: {} }
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as PersistedPermissions
      return { apps: parsed.apps ?? {} }
    } catch {
      return { apps: {} }
    }
  }

  private save(): void {
    const tmp = `${this.filePath}.tmp-${randomUUID()}`
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8')
    fs.renameSync(tmp, this.filePath)
  }

  private ensureApp(appId: string): AppPermissionState {
    if (!this.state.apps[appId]) {
      this.state.apps[appId] = { permissions: [], workspaces: [] }
    }
    return this.state.apps[appId]!
  }

  listGrants(appId: string): AppPermissionState {
    const entry = this.state.apps[appId]
    return {
      permissions: [...(entry?.permissions ?? [])],
      workspaces: [...(entry?.workspaces ?? [])],
    }
  }

  listAllGrants(): Record<string, AppPermissionState> {
    const copy: Record<string, AppPermissionState> = {}
    for (const [appId, entry] of Object.entries(this.state.apps)) {
      copy[appId] = {
        permissions: [...entry.permissions],
        workspaces: [...entry.workspaces],
      }
    }
    return copy
  }

  grantPermission(appId: string, perm: Permission): void {
    const entry = this.ensureApp(appId)
    if (!entry.permissions.includes(perm)) {
      entry.permissions.push(perm)
      this.save()
    }
  }

  revokePermission(appId: string, perm: Permission): void {
    const entry = this.ensureApp(appId)
    entry.permissions = entry.permissions.filter((p) => p !== perm)
    this.save()
  }

  grantWorkspace(appId: string, dirPath: string): string {
    const resolved = fs.realpathSync(path.resolve(dirPath))
    const stat = fs.statSync(resolved)
    if (!stat.isDirectory()) {
      throw new OkayError(OkayErrorCode.INVALID_MANIFEST, `Workspace is not a directory: ${resolved}`)
    }
    const entry = this.ensureApp(appId)
    if (!entry.workspaces.includes(resolved)) {
      entry.workspaces.push(resolved)
      this.save()
    }
    return resolved
  }

  revokeWorkspace(appId: string, dirPath: string): void {
    const resolved = path.resolve(dirPath)
    const entry = this.ensureApp(appId)
    entry.workspaces = entry.workspaces.filter((w) => w !== resolved)
    this.save()
  }

  async checkPermission(
    appId: string,
    perm: Permission,
    manifest: Pick<AppManifest, 'name' | 'permissions'>,
    confirmFn?: PermissionConfirmFn,
    reason?: string,
  ): Promise<void> {
    if (!manifest.permissions.includes(perm)) {
      throw new OkayError(
        OkayErrorCode.PERMISSION_NOT_DECLARED,
        `App "${appId}" attempted undeclared permission "${perm}"`,
        { details: { appId, permission: perm } },
      )
    }

    const entry = this.ensureApp(appId)
    if (entry.permissions.includes(perm)) {
      return
    }

    if (confirmFn) {
      const approved = await confirmFn({
        appId,
        appName: manifest.name,
        permission: perm,
        reason,
      })
      if (approved) {
        this.grantPermission(appId, perm)
        return
      }
    }

    throw new OkayError(
      OkayErrorCode.PERMISSION_DENIED,
      `Permission "${perm}" denied for app "${appId}"`,
      { details: { appId, permission: perm } },
    )
  }

  /**
   * Resolves a user-supplied path (relative to first workspace or absolute) and enforces
   * strict containment within one of the app's authorized workspace roots, including
   * following symlinks on existing ancestors to block symlink escape attacks.
   */
  resolveWorkspacePath(appId: string, targetPath: string): string {
    const grants = this.listGrants(appId)
    if (grants.workspaces.length === 0) {
      throw new OkayError(
        OkayErrorCode.PATH_OUTSIDE_WORKSPACE,
        `No authorized workspace directory for app "${appId}"`,
      )
    }

    const candidate = path.isAbsolute(targetPath)
      ? path.resolve(targetPath)
      : path.resolve(grants.workspaces[0]!, targetPath)

    // Walk up until an existing ancestor is found, realpath it, then re-append tail segments.
    const tail: string[] = []
    let cursor = candidate
    while (!fs.existsSync(cursor)) {
      const parent = path.dirname(cursor)
      if (parent === cursor) break
      tail.unshift(path.basename(cursor))
      cursor = parent
    }

    const realBase = fs.existsSync(cursor) ? fs.realpathSync(cursor) : cursor
    const realTarget = path.join(realBase, ...tail)

    const inside = grants.workspaces.some((root) => {
      const realRoot = fs.existsSync(root) ? fs.realpathSync(root) : path.resolve(root)
      const rel = path.relative(realRoot, realTarget)
      return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
    })

    if (!inside) {
      throw new OkayError(
        OkayErrorCode.PATH_OUTSIDE_WORKSPACE,
        `Access blocked outside authorized workspace: ${targetPath}`,
        { details: { appId, targetPath, resolvedPath: realTarget } },
      )
    }

    return realTarget
  }
}
