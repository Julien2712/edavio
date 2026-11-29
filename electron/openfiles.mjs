import { app, ipcMain } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

const EXT = /\.(pdf|docx|html?|md|markdown|txt|xlsx|xlsm|xls|csv|tsv|ods|pptx|edavio)$/i
const MAX = 200 * 1024 * 1024
let pending = []
let ready = false

const fromArgv = (argv) => argv.slice(1).filter((a) => !a.startsWith('-') && EXT.test(a) && fs.existsSync(a))

function read(file) {
  try {
    if (fs.statSync(file).size > MAX) return null
    return { name: path.basename(file), data: new Uint8Array(fs.readFileSync(file)) }
  } catch { return null }
}

/** "Open with Edavio" from the file explorer: files arrive through argv, second-instance or macOS open-file. */
export function setupOpenFiles(getWindow) {
  const push = (files) => {
    const items = files.map(read).filter(Boolean)
    if (!items.length) return
    const win = getWindow()
    if (ready && win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore()
      win.focus()
      win.webContents.send('files:open', items)
    } else pending.push(...items)
  }
  push(fromArgv(process.argv))
  app.on('second-instance', (_e, argv) => push(fromArgv(argv)))
  app.on('open-file', (e, file) => { e.preventDefault(); push([file]) })
  ipcMain.handle('files:pending', () => { ready = true; const p = pending; pending = []; return p })
}
