/** Crash recovery: periodic snapshots of the open documents, kept locally (IndexedDB). */
import type { ProjectFile } from './project'

const DB = 'edavio-recovery'

const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(DB, 1)
  r.onupgradeneeded = () => r.result.createObjectStore('snap')
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
})

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open()
  return new Promise((res, rej) => {
    const t = db.transaction('snap', mode)
    const rq = fn(t.objectStore('snap'))
    t.oncomplete = () => { db.close(); res(rq ? rq.result : undefined) }
    t.onerror = () => { db.close(); rej(t.error) }
  })
}

export const saveSnapshot = (tabId: string, p: ProjectFile) => run('readwrite', (s) => { s.put(p, tabId) }).catch(() => undefined)
export const dropSnapshot = (tabId: string) => run('readwrite', (s) => { s.delete(tabId) }).catch(() => undefined)
export const clearSnapshots = () => run('readwrite', (s) => { s.clear() }).catch(() => undefined)
export async function listSnapshots(): Promise<ProjectFile[]> {
  try { return ((await run<ProjectFile[]>('readonly', (s) => s.getAll())) ?? []).filter((p) => p?.app === 'edavio') } catch { return [] }
}
