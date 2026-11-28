import { app, dialog } from 'electron'
import { createRequire } from 'node:module'

const FR = String(app.getLocale()).toLowerCase().startsWith('fr')
const T = FR
  ? { title: 'Mise à jour disponible', msg: (v) => `Edavio ${v} a été téléchargé.`, detail: 'Redémarrer maintenant pour l\'installer ? Sinon, elle sera installée à la fermeture de l\'application.', now: 'Redémarrer', later: 'Plus tard' }
  : { title: 'Update available', msg: (v) => `Edavio ${v} has been downloaded.`, detail: 'Restart now to install it? Otherwise it will be installed when you quit the app.', now: 'Restart', later: 'Later' }

/** Checks GitHub Releases for a newer version (installed app only) and installs it on restart. */
export function setupAutoUpdate(getWindow) {
  if (!app.isPackaged) return
  let autoUpdater
  try { autoUpdater = createRequire(import.meta.url)('electron-updater').autoUpdater } catch { return }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('error', () => { /* offline or no release yet: stay silent */ })
  autoUpdater.on('update-downloaded', async (info) => {
    const win = getWindow()
    const opts = { type: 'info', buttons: [T.now, T.later], defaultId: 0, cancelId: 1, title: T.title, message: T.msg(info.version), detail: T.detail }
    const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
    if (response === 0) autoUpdater.quitAndInstall()
  })
  const check = () => { autoUpdater.checkForUpdates().catch(() => {}) }
  setTimeout(check, 8000)
  setInterval(check, 6 * 60 * 60 * 1000)
}
