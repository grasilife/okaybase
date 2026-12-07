import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('okayHostShell', {
  call: (method: string, params: Record<string, unknown> = {}) =>
    ipcRenderer.invoke('host:call', method, params),
  launchApp: (appId: string) => ipcRenderer.invoke('host:launchApp', appId),
  installApp: (appId: string) => ipcRenderer.invoke('host:installApp', appId),
  uninstallApp: (appId: string) => ipcRenderer.invoke('host:uninstallApp', appId),
  getNativeApps: () => ipcRenderer.invoke('host:getNativeApps'),
  revealPath: (targetPath: string) => ipcRenderer.invoke('host:revealPath', targetPath),
  installStoreToApplications: () => ipcRenderer.invoke('host:installStoreToApplications'),
  detectExternalApps: (items: unknown[]) => ipcRenderer.invoke('host:detectExternalApps', items),
  installExternalApp: (payload: unknown) => ipcRenderer.invoke('host:installExternalApp', payload),
  cancelInstall: (appId: string) => ipcRenderer.invoke('host:cancelInstall', appId),
  launchExternalApp: (detected: unknown) => ipcRenderer.invoke('host:launchExternalApp', detected),
  uninstallExternalApp: (detected: unknown) => ipcRenderer.invoke('host:uninstallExternalApp', detected),
  openExternalUrl: (url: string) => ipcRenderer.invoke('host:openExternalUrl', url),
  onInstallProgress: (cb: (ev: { appId: string; phase: string; percent: number; message: string }) => void) => {
    const handler = (_e: unknown, ev: { appId: string; phase: string; percent: number; message: string }) => cb(ev)
    ipcRenderer.on('host:installProgress', handler)
    return () => ipcRenderer.removeListener('host:installProgress', handler)
  },
  onDeepLink: (cb: (data: { appId: string }) => void) => {
    const handler = (_e: unknown, data: { appId: string }) => cb(data)
    ipcRenderer.on('host:deepLink', handler)
    return () => ipcRenderer.removeListener('host:deepLink', handler)
  },
  pickDirectory: () => ipcRenderer.invoke('host:pickDirectory'),
  getConfig: () => ipcRenderer.invoke('host:getConfig'),
  getBalance: () => ipcRenderer.invoke('host:getBalance'),
  setAuthSession: (data: { token: string; user: { id: string; email: string; name?: string } }) =>
    ipcRenderer.invoke('host:setAuthSession', data),
  signOut: () => ipcRenderer.invoke('host:signOut'),
})
