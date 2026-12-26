/** Recent files: metadata in localStorage, content (≤ 30 Mo) in IndexedDB, kept locally only. */
export interface RecentItem { id: string; name: string; route: string; size: number; ts: number; stored: boolean; /** lower-cased start of the text content, for searching */ text?: string }

const KEY = 'edavio-recent'
const MAX = 8
const LIMIT = 30 * 1024 * 1024
const DB = 'edavio-recent'

const read = (): RecentItem[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
const write = (l: RecentItem[]) => { try { localStorage.setItem(KEY, JSON.stringify(l)); window.dispatchEvent(new Event('edavio:recent')) } catch { /* ignore */ } }

const db = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(DB, 1)
  r.onupgradeneeded = () => r.result.createObjectStore('files')
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
})
const tx = async (mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void) => {
  const d = await db()
  return new Promise<unknown>((res, rej) => {
    const t = d.transaction('files', mode)
    const rq = fn(t.objectStore('files'))
    t.oncomplete = () => { d.close(); res(rq ? (rq as IDBRequest).result : undefined) }
    t.onerror = () => { d.close(); rej(t.error) }
  })
}

export const listRecent = () => read()

const TEXT_MAX = 20000

/** Plain text of a document (first pages / sheets only), used to search the recent list. Never leaves the device. */
async function extractText(file: File): Promise<string> {
  const n = file.name.toLowerCase()
  try {
    if (/\.(txt|md|markdown|csv|tsv|html?|json)$/.test(n)) return (await file.text()).slice(0, TEXT_MAX)
    if (n.endsWith('.pdf')) {
      const { loadPdfJs } = await import('../tools/shared/util')
      const doc = await (await loadPdfJs()).getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
      let out = ''
      for (let p = 1; p <= Math.min(doc.numPages, 15) && out.length < TEXT_MAX; p++) out += ((await (await doc.getPage(p)).getTextContent()).items as { str?: string }[]).map((i) => i.str ?? '').join(' ') + ' '
      void doc.loadingTask.destroy()
      return out.slice(0, TEXT_MAX)
    }
    if (n.endsWith('.docx')) {
      const mammoth = (await import('mammoth')).default
      return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value.slice(0, TEXT_MAX)
    }
    if (/\.(xlsx|xlsm|xls|ods)$/.test(n)) {
      const XLSX = await import('xlsx')
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 200 })
      return wb.SheetNames.map((s) => XLSX.utils.sheet_to_csv(wb.Sheets[s]!)).join(' ').slice(0, TEXT_MAX)
    }
    if (n.endsWith('.pptx')) {
      const zip = await (await import('jszip')).default.loadAsync(await file.arrayBuffer())
      let out = ''
      for (const f of Object.keys(zip.files).filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x))) out += (await zip.file(f)!.async('string')).replace(/<[^>]+>/g, ' ') + ' '
      return out.slice(0, TEXT_MAX)
    }
  } catch { /* unreadable: the file stays searchable by name */ }
  return ''
}

export async function addRecent(file: File, route: string) {
  const id = `${route}|${file.name}|${file.size}`
  const stored = file.size <= LIMIT
  const list = [{ id, name: file.name, route, size: file.size, ts: Date.now(), stored }, ...read().filter((x) => x.id !== id)]
  const dropped = list.slice(MAX)
  write(list.slice(0, MAX))
  void extractText(file).then((text) => {
    if (!text) return
    const cur = read()
    const at = cur.findIndex((x) => x.id === id)
    if (at >= 0) { cur[at] = { ...cur[at]!, text: text.toLowerCase().replace(/\s+/g, ' ') }; write(cur) }
  })
  try {
    if (stored) await tx('readwrite', (s) => { s.put(file, id) })
    for (const d of dropped) await tx('readwrite', (s) => { s.delete(d.id) })
  } catch { /* storage unavailable: still listed, reopens the tool */ }
}

export async function openRecent(item: RecentItem): Promise<File | null> {
  if (!item.stored) return null
  try {
    const b = (await tx('readonly', (s) => s.get(item.id))) as Blob | undefined
    return b ? new File([b], item.name, { type: b.type, lastModified: (b as Partial<File>).lastModified }) : null
  } catch { return null }
}

export async function clearRecent() {
  write([])
  try { await tx('readwrite', (s) => s.clear()) } catch { /* ignore */ }
}
