/** Recent files: metadata in localStorage, content (≤ 30 Mo) in IndexedDB, kept locally only. */
export interface RecentItem { id: string; name: string; route: string; size: number; ts: number; stored: boolean }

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

export async function addRecent(file: File, route: string) {
  const id = `${route}|${file.name}|${file.size}`
  const stored = file.size <= LIMIT
  const list = [{ id, name: file.name, route, size: file.size, ts: Date.now(), stored }, ...read().filter((x) => x.id !== id)]
  const dropped = list.slice(MAX)
  write(list.slice(0, MAX))
  try {
    if (stored) await tx('readwrite', (s) => { s.put(file, id) })
    for (const d of dropped) await tx('readwrite', (s) => { s.delete(d.id) })
  } catch { /* storage unavailable: still listed, reopens the tool */ }
}

export async function openRecent(item: RecentItem): Promise<File | null> {
  if (!item.stored) return null
  try {
    const b = (await tx('readonly', (s) => s.get(item.id))) as Blob | undefined
    return b ? new File([b], item.name, { type: b.type }) : null
  } catch { return null }
}

export async function clearRecent() {
  write([])
  try { await tx('readwrite', (s) => s.clear()) } catch { /* ignore */ }
}
