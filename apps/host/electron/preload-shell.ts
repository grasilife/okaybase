import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('okayHostShell', {
  call: (method: string, params: Record<string, unknown> = {}) =>
    ipcRenderer.invoke('host:call', method, params),
  launchApp: (appId: string) => ipcRenderer.invoke('host:launchApp', appId),
  pickDirectory: () => ipcRenderer.invoke('host:pickDirectory'),
  getConfig: () => ipcRenderer.invoke('host:getConfig'),
  getBalance: () => ipcRenderer.invoke('host:getBalance'),
  setAuthSession: (data: { token: string; user: { id: string; email: string; name?: string } }) =>
    ipcRenderer.invoke('host:setAuthSession', data),
})
