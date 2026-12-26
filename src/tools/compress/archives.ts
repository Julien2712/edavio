import JSZip from 'jszip'
import { uniqueName } from '../shared/util'
import type { Level } from './compressors'

export interface Entry { name: string; data: Uint8Array }

const enc = new TextEncoder()
const dec = new TextDecoder()

export async function gzip(data: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(s).arrayBuffer())
}
export async function gunzip(data: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(s).arrayBuffer())
}

function octal(n: number, len: number) { return n.toString(8).padStart(len - 1, '0') + '\0' }

function tarHeader(name: string, size: number, type: string): Uint8Array {
  const h = new Uint8Array(512)
  const put = (s: string, off: number, max = 100) => h.set(enc.encode(s).slice(0, max), off)
  put(name, 0)
  put(octal(0o644, 8), 100); put(octal(0, 8), 108); put(octal(0, 8), 116)
  put(octal(size, 12), 124); put(octal(Math.floor(Date.now() / 1000), 12), 136)
  put('        ', 148) // checksum placeholder
  put(type, 156)
  put('ustar\0', 257); put('00', 263)
  let sum = 0
  for (const b of h) sum += b
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148)
  return h
}
const padding = (n: number) => new Uint8Array((512 - (n % 512)) % 512)

/** PAX record: "<length> path=<name>\n", where the length counts itself. */
function paxPath(name: string): Uint8Array {
  const body = enc.encode(` path=${name}\n`).length
  let len = body + 1
  while (String(len).length + body !== len) len = String(len).length + body
  return enc.encode(`${len} path=${name}\n`)
}

export function makeTar(entries: Entry[]): Uint8Array {
  const parts: Uint8Array[] = []
  for (const e of entries) {
    // the classic header only holds 100 bytes of name
    if (enc.encode(e.name).length > 100 || /[^\x20-\x7e]/.test(e.name)) {
      const rec = paxPath(e.name)
      parts.push(tarHeader('PaxHeader', rec.length, 'x'), rec, padding(rec.length))
    }
    parts.push(tarHeader(e.name, e.data.length, '0'), e.data, padding(e.data.length))
  }
  parts.push(new Uint8Array(1024))
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

export function parseTar(buf: Uint8Array): Entry[] {
  const out: Entry[] = []
  const str = (h: Uint8Array, a: number, b: number) => dec.decode(h.subarray(a, b)).replace(/\0.*$/s, '')
  let o = 0
  let longName = ''
  while (o + 512 <= buf.length) {
    const h = buf.subarray(o, o + 512)
    if (h.every((b) => b === 0)) break
    const prefix = str(h, 257, 263) === 'ustar' && h[262] === 0 ? str(h, 345, 500) : ''
    const name = longName || (prefix ? `${prefix}/` : '') + str(h, 0, 100)
    const size = parseInt(str(h, 124, 136).trim() || '0', 8)
    const type = String.fromCharCode(h[156] || 0x30)
    o += 512
    const data = buf.subarray(o, o + size)
    if (type === 'L') longName = dec.decode(data).replace(/\0.*$/s, '') // GNU long name
    else if (type === 'x') longName = dec.decode(data).match(/\d+ path=([^\n]*)\n/)?.[1] ?? '' // PAX
    else {
      longName = ''
      if (type === '0' && name) out.push({ name, data: data.slice() })
    }
    o += Math.ceil(size / 512) * 512
  }
  return out
}

const LEVEL: Record<Level, number> = { light: 3, balanced: 6, max: 9 }

export async function createArchive(files: File[], kind: 'zip' | 'tar.gz', level: Level): Promise<Blob> {
  const used = new Set<string>()
  const rel = (f: File) => uniqueName(used, (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name)
  if (kind === 'zip') {
    const zip = new JSZip()
    for (const f of files) zip.file(rel(f), f)
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: LEVEL[level] } })
  }
  const entries: Entry[] = []
  for (const f of files) entries.push({ name: rel(f), data: new Uint8Array(await f.arrayBuffer()) })
  return new Blob([(await gzip(makeTar(entries))) as BlobPart], { type: 'application/gzip' })
}

export async function extractArchive(file: File): Promise<Entry[]> {
  const n = file.name.toLowerCase()
  const buf = new Uint8Array(await file.arrayBuffer())
  if (n.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(buf)
    const out: Entry[] = []
    for (const [name, e] of Object.entries(zip.files)) if (!e.dir) out.push({ name, data: await e.async('uint8array') })
    return out
  }
  if (n.endsWith('.tar')) return parseTar(buf)
  if (n.endsWith('.tar.gz') || n.endsWith('.tgz')) return parseTar(await gunzip(buf))
  if (n.endsWith('.gz')) return [{ name: file.name.replace(/\.gz$/i, ''), data: await gunzip(buf) }]
  if (/\.(7z|rar|cab|iso)$/i.test(n)) return extractWithLibarchive(file)
  throw new Error('unsupported')
}

/** 7Z, RAR (and other formats libarchive knows) — read-only, runs as WebAssembly. */
async function extractWithLibarchive(file: File): Promise<Entry[]> {
  const { Archive } = await import('libarchive.js')
  Archive.init({ workerUrl: new URL('libarchive/worker-bundle.js', document.baseURI).toString() })
  const ar = await Archive.open(file)
  try {
    if (await ar.hasEncryptedData()) throw new Error('encrypted')
    const out: Entry[] = []
    const walk = async (node: Record<string, unknown>, prefix: string) => {
      for (const [k, v] of Object.entries(node)) {
        if (v instanceof File || v instanceof Blob) out.push({ name: prefix + k, data: new Uint8Array(await v.arrayBuffer()) })
        else await walk(v as Record<string, unknown>, prefix + k + '/')
      }
    }
    await walk((await ar.extractFiles()) as Record<string, unknown>, '')
    return out
  } finally {
    await ar.close()
  }
}
