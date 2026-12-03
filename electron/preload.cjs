// Sandboxed preload (CommonJS). Exposes only the video-download bridge.
const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('edavio', {
  files: {
    pending: () => ipcRenderer.invoke('files:pending'),
    // Real path of a file the user picked or dropped. Empty for in-memory File objects.
    rememberFile: (file) => {
      let filePath = ''
      try { filePath = webUtils.getPathForFile(file) || '' } catch { filePath = '' }
      if (!filePath) return Promise.resolve('')
      return ipcRenderer.invoke('files:remember', filePath)
    },
    saveProject: (opts) => ipcRenderer.invoke('files:saveProject', opts),
    onOpen: (cb) => {
      const fn = (_e, items) => cb(items)
      ipcRenderer.on('files:open', fn)
      return () => ipcRenderer.removeListener('files:open', fn)
    },
  },
  update: {
    // Fires once a new version has finished downloading in the background and is ready to install.
    onAvailable: (cb) => {
      const fn = (_e, data) => cb(data)
      ipcRenderer.on('update:available', fn)
      return () => ipcRenderer.removeListener('update:available', fn)
    },
    restart: () => ipcRenderer.invoke('update:restart'),
  },
  ytdlp: {
    status: () => ipcRenderer.invoke('ytdlp:status'),
    install: () => ipcRenderer.invoke('ytdlp:install'),
    info: (url) => ipcRenderer.invoke('ytdlp:info', url),
    chooseDir: () => ipcRenderer.invoke('ytdlp:chooseDir'),
    download: (opts) => ipcRenderer.invoke('ytdlp:download', opts),
    cancel: (id) => ipcRenderer.invoke('ytdlp:cancel', id),
    reveal: (file) => ipcRenderer.invoke('ytdlp:reveal', file),
    onProgress: (cb) => {
      const fn = (_e, data) => cb(data)
      ipcRenderer.on('ytdlp:progress', fn)
      return () => ipcRenderer.removeListener('ytdlp:progress', fn)
    },
  },
})
