const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('mitysing', {
  version: () => ipcRenderer.invoke('app:version'),
  openForCasting: () => ipcRenderer.invoke('tv:open'),
  quiet: on => ipcRenderer.invoke('tap:quiet', on),
  onUpdate: cb => { ipcRenderer.on('update', (_e, s) => cb(s)) },
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
})
