import { app, dialog, ipcMain } from 'electron'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const EXT = /\.(pdf|docx|html?|md|markdown|txt|rtf|xlsx|xlsm|xls|csv|tsv|ods|pptx|edavio)$/i
const MAX = 200 * 1024 * 1024
const PROG_ID = 'Edavio.Project'
let pending = []
let ready = false
/** Paths this session may overwrite without asking again (opened or saved by the user). */
const allowed = new Set()

const fromArgv = (argv) => argv.slice(1).filter((a) => !a.startsWith('-') && EXT.test(a) && fs.existsSync(a))

function read(file) {
  try {
    if (fs.statSync(file).size > MAX) return null
    const resolved = path.resolve(file)
    if (resolved.toLowerCase().endsWith('.edavio')) allowed.add(resolved)
    return { name: path.basename(file), path: resolved, modified: fs.statSync(file).mtimeMs, data: new Uint8Array(fs.readFileSync(file)) }
  } catch { return null }
}

async function readRegDefault(key) {
  try {
    const { stdout } = await execFileAsync('reg', ['query', key, '/ve'], { windowsHide: true })
    const line = stdout.split(/\r?\n/).find((l) => /\bREG_\w+\b/i.test(l))
    const val = line?.match(/\bREG_\w+\s+(.*)$/i)?.[1]?.trim()
    if (!val || /^\((value not set|valeur non d.+finie)\)$/i.test(val)) return null
    return val
  } catch {
    return null
  }
}

/** Registers .edavio in HKCU on Windows so double-clicking launches Edavio and shows its icon. */
export async function ensureEdavioFileAssociation() {
  if (process.platform !== 'win32') return
  try {
    const exe = process.execPath
    const appPath = app.getAppPath()
    const resIco = path.join(path.dirname(exe), 'resources', 'edavio.ico')
    const devIco = path.join(appPath, 'public', 'icon.ico')
    const desiredIcon = app.isPackaged
      ? (fs.existsSync(resIco) ? resIco : `${exe},0`)
      : (fs.existsSync(devIco) ? devIco : `${exe},0`)
    const desiredCmd = app.isPackaged ? `"${exe}" "%1"` : `"${exe}" "${appPath}" "%1"`

    const [curExt, curCmd, curIcon] = await Promise.all([
      readRegDefault('HKCU\\Software\\Classes\\.edavio'),
      readRegDefault(`HKCU\\Software\\Classes\\${PROG_ID}\\shell\\open\\command`),
      readRegDefault(`HKCU\\Software\\Classes\\${PROG_ID}\\DefaultIcon`),
    ])

    // If an installed packaged Edavio already owns .edavio, do not overwrite it from dev mode.
    if (!app.isPackaged && curCmd) {
      const m = curCmd.match(/^"([^"]+)"/)
      if (m?.[1] && !/electron\.exe$/i.test(m[1]) && fs.existsSync(m[1])) return
    }

    if (curExt === PROG_ID && curCmd === desiredCmd && curIcon === desiredIcon) return

    const ps = (s) => `'${String(s).replace(/'/g, "''")}'`
    const script = [
      `$ErrorActionPreference = 'Stop'`,
      `$null = New-Item -Path 'HKCU:\\Software\\Classes\\.edavio' -Force`,
      `Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\.edavio' -Name '(Default)' -Value ${ps(PROG_ID)}`,
      `Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\.edavio' -Name 'Content Type' -Value 'application/x-edavio'`,
      `$null = New-Item -Path 'HKCU:\\Software\\Classes\\.edavio\\OpenWithProgids' -Force`,
      `Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\.edavio\\OpenWithProgids' -Name ${ps(PROG_ID)} -Value ''`,
      `$null = New-Item -Path 'HKCU:\\Software\\Classes\\${PROG_ID}' -Force`,
      `Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\${PROG_ID}' -Name '(Default)' -Value 'Edavio Project'`,
      `$null = New-Item -Path 'HKCU:\\Software\\Classes\\${PROG_ID}\\DefaultIcon' -Force`,
      `Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\${PROG_ID}\\DefaultIcon' -Name '(Default)' -Value ${ps(desiredIcon)}`,
      `$null = New-Item -Path 'HKCU:\\Software\\Classes\\${PROG_ID}\\shell' -Force`,
      `Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\${PROG_ID}\\shell' -Name '(Default)' -Value 'open'`,
      `$null = New-Item -Path 'HKCU:\\Software\\Classes\\${PROG_ID}\\shell\\open' -Force`,
      `Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\${PROG_ID}\\shell\\open' -Name '(Default)' -Value 'Open with Edavio'`,
      `$null = New-Item -Path 'HKCU:\\Software\\Classes\\${PROG_ID}\\shell\\open\\command' -Force`,
      `Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\${PROG_ID}\\shell\\open\\command' -Name '(Default)' -Value ${ps(desiredCmd)}`,
      `Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class EdavioShell { [DllImport("shell32.dll")] public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2); }'`,
      `[EdavioShell]::SHChangeNotify(0x08000000, 0x1000, [IntPtr]::Zero, [IntPtr]::Zero)`,
    ].join('; ')
    const encoded = Buffer.from(script, 'utf16le').toString('base64')
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true })
  } catch (err) { console.error('[openfiles] file association:', err) }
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
  ipcMain.handle('files:remember', (_e, filePath) => {
    const resolved = path.resolve(String(filePath || ''))
    if (!resolved.toLowerCase().endsWith('.edavio') || !fs.existsSync(resolved)) return ''
    allowed.add(resolved)
    return resolved
  })
  ipcMain.handle('files:saveProject', async (_e, { filename, data, filePath, saveAs }) => {
    const win = getWindow()
    const base = String(filename || 'edavio.edavio').replace(/[\\/:*?"<>|]+/g, '_')
    const named = /\.edavio$/i.test(base) ? base : `${base}.edavio`
    const known = typeof filePath === 'string' && filePath ? path.resolve(filePath) : ''
    if (!saveAs && known && allowed.has(known)) {
      try {
        await fs.promises.writeFile(known, String(data), 'utf8')
        return { ok: true, filePath: known }
      } catch (err) {
        console.error('[openfiles] overwrite:', err)
      }
    }
    const isFr = app.getLocale().toLowerCase().startsWith('fr')
    const defaultPath = known ? path.join(path.dirname(known), named) : named
    const opts = {
      title: isFr ? 'Enregistrer sous' : 'Save as',
      defaultPath,
      filters: [{ name: isFr ? 'Projet Edavio' : 'Edavio Project', extensions: ['edavio'] }],
    }
    const res = win && !win.isDestroyed() ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (res.canceled || !res.filePath) return { ok: false }
    const out = path.resolve(/\.edavio$/i.test(res.filePath) ? res.filePath : `${res.filePath}.edavio`)
    await fs.promises.writeFile(out, String(data), 'utf8')
    allowed.add(out)
    return { ok: true, filePath: out }
  })
}
