import { contextBridge, ipcRenderer } from 'electron'

function getAppIdFromArgs(): string {
  const arg = process.argv.find((a) => a.startsWith('--okaybase-app-id='))
  return arg ? arg.slice('--okaybase-app-id='.length) : ''
}

const appId = getAppIdFromArgs()

contextBridge.exposeInMainWorld('__OKAYBASE_BRIDGE__', {
  appId,
  invokeLocalFn: (
    fnName: string,
    input: unknown,
    opts?: { onProgress?: (percent: number, message?: string) => void },
  ) => {
    const reqId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const channel = `app:progress:${reqId}`
    const listener = (_ev: unknown, payload: { percent: number; message?: string }) => {
      opts?.onProgress?.(payload.percent, payload.message)
    }
    if (opts?.onProgress) {
      ipcRenderer.on(channel, listener)
    }
    return ipcRenderer
      .invoke('app:invokeLocalFn', { reqId, fnName, input })
      .finally(() => {
        if (opts?.onProgress) {
          ipcRenderer.removeListener(channel, listener)
        }
      })
  },
  aiChatStream: (
    req: unknown,
    onChunk: (chunk: { deltaText: string; done: boolean; usage?: unknown; provider: string }) => void,
  ) => {
    const reqId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const channel = `app:aiChunk:${reqId}`
    const listener = (
      _ev: unknown,
      chunk: { deltaText: string; done: boolean; usage?: unknown; provider: string },
    ) => {
      onChunk(chunk)
    }
    ipcRenderer.on(channel, listener)
    return ipcRenderer
      .invoke('app:aiChatStream', { reqId, req })
      .finally(() => {
        ipcRenderer.removeListener(channel, listener)
      })
  },
  sync: {
    upsert: (table: string, recordId: string, data: Record<string, unknown>) =>
      ipcRenderer.invoke('app:sync', { op: 'upsert', table, recordId, data }),
    list: (table: string) => ipcRenderer.invoke('app:sync', { op: 'list', table }),
    remove: (table: string, recordId: string) =>
      ipcRenderer.invoke('app:sync', { op: 'remove', table, recordId }),
    pull: () => ipcRenderer.invoke('app:sync', { op: 'pull' }),
    push: () => ipcRenderer.invoke('app:sync', { op: 'push' }),
  },
  getAuthState: () => ipcRenderer.invoke('app:getAuthState'),
  pickWorkspace: () => ipcRenderer.invoke('app:pickWorkspace'),
  pickMediaFile: () => ipcRenderer.invoke('app:pickMediaFile'),
  revealInFinder: (fileName: string) => ipcRenderer.invoke('app:revealInFinder', fileName),
})
