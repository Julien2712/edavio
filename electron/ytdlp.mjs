import { app, dialog, ipcMain, net, shell } from 'electron'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { asciiName, safeName } from './names.mjs'

const binDir = () => path.join(app.getPath('userData'), 'bin')
const ownBinary = () => path.join(binDir(), process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')
const ASSET = process.platform === 'win32' ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp'
const jobs = new Map()
// Optional: if the package is not installed yet (npm install), the app still starts and only the merge step is unavailable.
let ffmpegStatic = null
try { ffmpegStatic = createRequire(import.meta.url)('ffmpeg-static') } catch { /* run `npm install` */ }
const ffmpegPath = ffmpegStatic ? String(ffmpegStatic).replace('app.asar', 'app.asar.unpacked') : null

// YouTube now needs a JavaScript runtime to solve its player challenges: Electron itself can act as Node.js.
// A real Node.js on the PATH is preferred (reliable); otherwise Electron itself is used as Node.
let nodeOnPath
const hasNode = async () => (nodeOnPath ??= !!(await run('node', ['--version'])))
const runtimeArgs = async () => ['--js-runtimes', (await hasNode()) ? 'node' : `node:${process.execPath}`]
const runtimeEnv = async () => ({ ...((await hasNode()) ? process.env : { ...process.env, ELECTRON_RUN_AS_NODE: '1' }), PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' })

function uniquePath(dir, base, ext) {
  let n = 1, f = path.join(dir, `${base}${ext}`)
  while (fs.existsSync(f)) f = path.join(dir, `${base} (${++n})${ext}`)
  return f
}
function prettyRename(file, titleFile, customName) {
  try {
    const title = fs.existsSync(titleFile) ? fs.readFileSync(titleFile, 'utf8').split(/\r?\n/)[0].trim() : ''
    fs.rmSync(titleFile, { force: true })
    const raw = (typeof customName === 'string' && customName.trim()) ? customName.trim() : title
    if (!raw) return file
    const dir = path.dirname(file), ext = path.extname(file)
    for (const base of [safeName(raw), asciiName(raw)]) {
      if (!base) continue
      const dest = uniquePath(dir, base, ext)
      try { fs.renameSync(file, dest); return dest } catch { /* try the ASCII variant */ }
    }
  } catch { /* keep the id-based name */ }
  return file
}

function run(bin, args) {
  return new Promise((resolve) => {
    let out = ''
    const p = spawn(bin, args, { windowsHide: true })
    p.stdout.on('data', (d) => (out += d))
    p.on('error', () => resolve(null))
    p.on('close', (code) => resolve(code === 0 ? out.trim() : null))
  })
}

/** yt-dlp from the PATH if present, otherwise the copy Edavio downloaded itself. */
async function locate() {
  const own = ownBinary()
  if (fs.existsSync(own)) { const v = await run(own, ['--version']); if (v) return { bin: own, version: v } }
  const v = await run('yt-dlp', ['--version'])
  return v ? { bin: 'yt-dlp', version: v } : null
}

/** Kills yt-dlp and everything it started (on Windows yt-dlp.exe spawns child processes, so a plain kill() is not enough). */
function killJob(id) {
  const j = jobs.get(id)
  if (!j) return
  j.cancelled = true
  if (!j.proc) return // still preparing: the download checks the flag before it starts
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(j.proc.pid), '/T', '/F'], { windowsHide: true })
  else j.proc.kill('SIGKILL')
  j.finish({ ok: false, error: 'cancelled' })
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Replaces `dest` with `tmp`, retrying briefly on Windows EPERM/EBUSY
 * (e.g. Windows Defender scanning the freshly written .exe).
 */
async function replaceBinarySafe(tmp, dest) {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      fs.renameSync(tmp, dest)
      return
    } catch (err) {
      const code = err?.code
      if ((code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') && attempt < 7) {
        await sleep(150 * (attempt + 1))
        continue
      }
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') {
        fs.copyFileSync(tmp, dest)
        fs.rmSync(tmp, { force: true })
        return
      }
      throw err
    }
  }
}

export function registerYtDlp(getWindow) {
  const trusted = (e) => e.sender === getWindow()?.webContents

  ipcMain.handle('ytdlp:status', async (e) => {
    if (!trusted(e)) return null
    const f = await locate()
    return { available: !!f, version: f?.version ?? null, downloads: app.getPath('downloads') }
  })

  // Official release binary from github.com/yt-dlp/yt-dlp (also used to update it).
  ipcMain.handle('ytdlp:install', async (e) => {
    if (!trusted(e)) return { ok: false }
    if (jobs.size > 0) {
      return { ok: false, error: 'busy' }
    }
    const tmp = ownBinary() + '.part'
    try {
      const res = await net.fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${ASSET}`)
      if (!res.ok) throw new Error('HTTP ' + res.status)
      fs.mkdirSync(binDir(), { recursive: true })
      fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()))
      if (process.platform !== 'win32') fs.chmodSync(tmp, 0o755)
      await replaceBinarySafe(tmp, ownBinary())
      return { ok: true, version: (await run(ownBinary(), ['--version'])) ?? '' }
    } catch (err) {
      fs.rmSync(tmp, { force: true })
      return { ok: false, error: String(err?.message ?? err) }
    }
  })

  // Title, channel, duration and thumbnail of a link, shown before downloading.
  ipcMain.handle('ytdlp:info', async (e, url) => {
    if (!trusted(e)) return null
    let parsed
    try { parsed = new URL(url) } catch { return null }
    if (!/^https?:$/.test(parsed.protocol)) return null
    const dataUrl = async (u) => { try { const r = await net.fetch(u); return `data:${r.headers.get('content-type') ?? 'image/jpeg'};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}` } catch { return null } }
    // Fast path for YouTube: the public oEmbed endpoint answers in a fraction of a second.
    if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(parsed.hostname)) {
      try {
        const r = await net.fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(parsed.toString())}`)
        if (r.ok) { const j = await r.json(); return { title: j.title, uploader: j.author_name, duration: '', thumbnail: j.thumbnail_url ? await dataUrl(j.thumbnail_url) : null } }
      } catch { /* fall back to yt-dlp */ }
    }
    const found = await locate()
    if (!found) return null
    const rtArgs = await runtimeArgs(), rtEnv = await runtimeEnv()
    const out = await new Promise((resolve) => {
      let buf = ''
      const p = spawn(found.bin, ['--no-playlist', '--skip-download', '--no-warnings', ...rtArgs, '--print', '%(title)s\t%(uploader)s\t%(duration_string)s\t%(thumbnail)s', '--', parsed.toString()], { windowsHide: true, env: rtEnv })
      const timer = setTimeout(() => p.kill(), 30000)
      p.stdout.on('data', (d) => (buf += d))
      p.on('error', () => resolve(null))
      p.on('close', (code) => { clearTimeout(timer); resolve(code === 0 ? buf.trim().split('\n')[0] : null) })
    })
    if (!out) return null
    const [title, uploader, duration, thumb] = out.split('\t')
    let thumbnail = null
    try { if (thumb?.startsWith('http')) { const r = await net.fetch(thumb); thumbnail = `data:${r.headers.get('content-type') ?? 'image/jpeg'};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}` } } catch { /* no thumbnail */ }
    return { title, uploader, duration: duration === 'NA' ? '' : duration, thumbnail }
  })

  ipcMain.handle('ytdlp:chooseDir', async (e) => {
    if (!trusted(e)) return null
    const r = await dialog.showOpenDialog(getWindow(), { properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('downloads') })
    return r.canceled ? null : r.filePaths[0]
  })

  ipcMain.handle('ytdlp:reveal', (e, file) => { if (trusted(e) && typeof file === 'string') shell.showItemInFolder(file) })

  ipcMain.handle('ytdlp:cancel', (e, id) => { if (trusted(e)) killJob(id) })

  ipcMain.handle('ytdlp:download', async (e, opts) => {
    if (!trusted(e)) return { ok: false }
    const { id, url, mode, height, dir, filename, playlist } = opts ?? {}
    let parsed
    try { parsed = new URL(url) } catch { return { ok: false, error: 'url' } }
    if (!/^https?:$/.test(parsed.protocol)) return { ok: false, error: 'url' }
    const job = { proc: null, finish: () => {}, cancelled: false }
    jobs.set(id, job)
    const found = await locate()
    if (!found) { jobs.delete(id); return { ok: false, error: 'missing' } }
    const target = typeof dir === 'string' && fs.existsSync(dir) ? dir : app.getPath('downloads')
    const h = Number.isFinite(+height) && +height > 0 ? Math.round(+height) : 0
    const cap = h ? `[height<=${h}]` : ''
    const fmtArgs = mode === 'audio'
      ? ['-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', '0']
      : ['-f', `bv*${cap}[vcodec^=avc1]+ba[ext=m4a]/bv*${cap}+ba/b${cap}/b`, '--merge-output-format', 'mp4']
    const dlEnv = { ...(await runtimeEnv()), PYTHONUNBUFFERED: '1' }
    const titleFile = path.join(app.getPath('temp'), `edavio-${String(id).replace(/[^\w-]/g, '')}.title`)
    const outTpl = playlist ? '%(playlist_index)02d - %(title)s.%(ext)s' : '%(id)s.%(ext)s'
    const args = [
      '--newline', '--progress', '--color', 'never',
      playlist ? '--yes-playlist' : '--no-playlist',
      '--no-warnings', '--windows-filenames', '--no-mtime', '--file-access-retries', '30', '--retries', '10',
      ...(await runtimeArgs()),
      ...(ffmpegPath ? ['--ffmpeg-location', ffmpegPath] : []),
      '--progress-template', 'download:EDAVIO_DL:%(progress._percent_str)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress._speed_str)s|%(progress._eta_str)s',
      '--progress-template', 'postprocess:EDAVIO_PP:%(progress.status)s',
      ...fmtArgs, '-P', target,
      ...(playlist ? [] : ['--print-to-file', 'pre_process:%(title)s', titleFile]),
      '-o', outTpl, '--print', 'after_move:filepath', '--', parsed.toString(),
    ]
    const send = (data) => getWindow()?.webContents.send('ytdlp:progress', { id, ...data })
    const ansiRe = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')
    const stripAnsi = (s) => s.replace(ansiRe, '').trim()
    let phase = 0
    let lastRawPct = 0
    const parseProgressLine = (line) => {
      if (line.startsWith('EDAVIO_PP:')) {
        const status = line.slice(10).trim()
        if (status === 'started' || status === 'processing') {
          send({ percent: 99, speed: undefined, eta: undefined, log: '@finalizing' })
        }
        return true
      }
      if (!line.startsWith('EDAVIO_DL:')) return false
      const [pctStr, dlStr, totStr, estStr, speed, eta] = line.slice(10).split('|')
      const dl = parseFloat(dlStr ?? '')
      const tot = parseFloat(totStr ?? '') || parseFloat(estStr ?? '')
      const rawPct = parseFloat(pctStr ?? '')
      const pct = Number.isFinite(rawPct)
        ? rawPct
        : (Number.isFinite(dl) && Number.isFinite(tot) && tot > 0 ? (dl / tot) * 100 : 0)
      if (!playlist && mode === 'video') {
        if (pct < 15 && lastRawPct > 80) phase = 1
        lastRawPct = pct
      }
      const overall = playlist
        ? pct
        : mode === 'audio'
          ? pct * 0.95
          : phase === 0
            ? pct * 0.7
            : 70 + pct * 0.28
      send({
        percent: Math.max(0, Math.min(99, overall)),
        speed: speed && speed.trim() !== 'NA' ? speed.trim() : undefined,
        eta: eta && eta.trim() !== 'NA' ? eta.trim() : undefined,
      })
      return true
    }
    if (job.cancelled) { jobs.delete(id); return { ok: false, error: 'cancelled' } }
    return await new Promise((resolve) => {
      const p = spawn(found.bin, args, { windowsHide: true, env: dlEnv })
      let done = false
      const finish = (r) => { if (done) return; done = true; jobs.delete(id); resolve(r) }
      Object.assign(job, { proc: p, finish })
      let file = '', err = '', outBuf = '', errBuf = ''
      p.stdout.on('data', (d) => {
        outBuf += String(d)
        const lines = outBuf.split(/\r?\n|\r/)
        outBuf = lines.pop() ?? ''
        for (const rawLine of lines) {
          const line = stripAnsi(rawLine)
          if (!line || parseProgressLine(line)) continue
          file = line
          send({ log: file.slice(0, 160) })
        }
      })
      p.stderr.on('data', (d) => {
        errBuf += String(d)
        const lines = errBuf.split(/\r?\n|\r/)
        errBuf = lines.pop() ?? ''
        for (const rawLine of lines) {
          const line = stripAnsi(rawLine)
          if (!line || parseProgressLine(line)) continue
          err += line + '\n'
          send({ log: line.slice(0, 160) })
        }
      })
      p.on('error', () => finish({ ok: false, error: 'spawn' }))
      p.on('close', (code, sig) => finish(code === 0 && file ? { ok: true, file: playlist ? path.normalize(file) : prettyRename(path.normalize(file), titleFile, filename) } : { ok: false, error: sig ? 'cancelled' : err.split('\n').filter(Boolean).pop() ?? 'failed' }))
    })
  })
}
