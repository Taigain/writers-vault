const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('wvBridge', {
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  /** «Перезапустить и установить»: flush сохранений → тихая установка → запуск новой версии. */
  installUpdate: () => ipcRenderer.invoke('update:install'),
  getUpdateState: () => ipcRenderer.invoke('update:state'),
  saveWorkspace: (json) => ipcRenderer.invoke('wv-workspace-save', json),
  seenGet: () => ipcRenderer.invoke('wv-seen-get'),
  seenSet: (v) => ipcRenderer.invoke('wv-seen-set', v),
  onUpdateStatus: (cb) => {
    const listener = (_e, status, payload) => cb(status, payload || null)
    ipcRenderer.on('update:status', listener)
    return () => ipcRenderer.removeListener('update:status', listener)
  },
})

contextBridge.exposeInMainWorld('wvDesktop', {
  openExternal: (url) => ipcRenderer.invoke('wv-open-external', url),
})