import { app, ipcMain } from 'electron'
import { createRequire } from 'node:module'

/**
 * Checks GitHub Releases for a newer version (installed app only), downloads it quietly in the
 * background, and tells the renderer once it's ready to install so the app itself can show the
 * notice (see UpdateNotice.tsx) rather than a native OS dialog.
 */
export function setupAutoUpdate(getWindow) {
  if (!app.isPackaged) return
  let autoUpdater
  try { autoUpdater = createRequire(import.meta.url)('electron-updater').autoUpdater } catch { return }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('error', () => { /* offline or no release yet: stay silent */ })
  autoUpdater.on('update-downloaded', (info) => {
    getWindow()?.webContents.send('update:available', { version: info.version })
  })
  ipcMain.handle('update:restart', () => { autoUpdater.quitAndInstall() })
  const check = () => { autoUpdater.checkForUpdates().catch(() => {}) }
  setTimeout(check, 8000)
  setInterval(check, 6 * 60 * 60 * 1000)
}
