import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { addRecent } from './recent'
import { clearSnapshots, dropSnapshot, listSnapshots, saveSnapshot } from './recovery'
import { KIND_ROUTE, downloadFile, isProjectFile, projectBlob, projectFilename, readProject, routeForFile, type ProjectFile } from './project'

export interface TabInit {
  file?: File
  newBlank?: boolean
  project?: ProjectFile
  /** project brought back after a crash: never saved by the user, so it starts as unsaved work */
  recovered?: boolean
}

export interface Tab {
  id: string
  route: string
  title: string
  /** An editor with loaded content: closing it asks for confirmation */
  hasContent: boolean
  /** Changes since the last save: drives the tab's unsaved-work dot */
  dirty: boolean
  init: TabInit | null
  recovered: boolean
  /** where the tab was opened from: the Create or the Edit section */
  origin: 'create' | 'edit'
  /** identity of the opened file (name, size, date), to avoid opening the same file twice */
  key?: string
}

export interface Saver {
  project: () => Promise<ProjectFile> | ProjectFile
  /** identity of the current content; compared with the one captured when a save started */
  version: () => readonly unknown[]
  markSaved: (version: readonly unknown[]) => void
}
export interface FileOrigin { path?: string; handle?: FileSystemFileHandle }

interface Workspace {
  tabs: Tab[]
  activeId: string | null
  open: (route: string, init?: TabInit | null) => string
  activate: (id: string) => void
  requestClose: (id: string) => void
  /** close several tabs at once (asks once if some hold work) */
  closeMany: (ids: string[]) => void
  patch: (id: string, p: Partial<Pick<Tab, 'title' | 'hasContent' | 'dirty'>>) => void
  registerSaver: (id: string, fn: Saver | null) => void
  clearInit: (id: string) => void
  moveTab: (id: string, before: string | null) => void
  /** Writes the project. Without a known location (or with saveAs), opens Save As. */
  saveProject: (id: string, opts?: { saveAs?: boolean }) => Promise<boolean>
  openProjectFile: (file: File, origin?: FileOrigin) => Promise<void>
  /** Opens any supported file in the right editor (new tab); tells the user when it can't. */
  openFile: (file: File, origin?: FileOrigin) => Promise<void>
  /** The document was exported in its own format: nothing is left to lose. */
  markExported: (id: string) => void
  notify: (message: string) => void
  tabsRef: React.MutableRefObject<Tab[]>
  activeRef: React.MutableRefObject<string | null>
}

const Ctx = createContext<Workspace | null>(null)
export const TabIdContext = createContext<string | null>(null)

export function useWorkspace(): Workspace {
  const w = useContext(Ctx)
  if (!w) throw new Error('useWorkspace outside provider')
  return w
}

let counter = 0

export const sameVersion = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]))

type PermHandle = FileSystemFileHandle & {
  queryPermission?: (desc: { mode: 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (desc: { mode: 'readwrite' }) => Promise<PermissionState>
}

async function writeProjectHandle(handle: FileSystemFileHandle, blob: Blob) {
  const h = handle as PermHandle
  const perm = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'granted'
  if (perm !== 'granted') {
    const next = h.requestPermission ? await h.requestPermission({ mode: 'readwrite' }) : 'denied'
    if (next !== 'granted') throw new DOMException('Permission denied', 'NotAllowedError')
  }
  const writable = await handle.createWritable()
  await writable.write(blob)
  await writable.close()
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  /** false on Home, Convert…: the active tab is then mounted but not on screen */
  const onEditor = useRef(false)
  onEditor.current = Object.values(KIND_ROUTE).includes(pathname)
  const [toast, setToast] = useState<string | null>(null)
  const notify = useCallback((message: string) => setToast(message), [])
  useEffect(() => {
    if (!toast) return
    const k = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(k)
  }, [toast])
  const [tabs, setTabs] = useState<Tab[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [closing, setClosing] = useState<string | null>(null)
  const tabsRef = useRef<Tab[]>([])
  const activeRef = useRef<string | null>(null)
  const savers = useRef(new Map<string, Saver>())
  /** Desktop: absolute path of the .edavio file this tab is saved to. */
  const locations = useRef(new Map<string, string>())
  /** Browser: file handle from Save As or from a dropped .edavio. */
  const handles = useRef(new Map<string, FileSystemFileHandle>())
  const saving = useRef(new Set<string>())

  const forget = (id: string) => {
    savers.current.delete(id)
    locations.current.delete(id)
    handles.current.delete(id)
  }

  const setTabsSync = useCallback((next: Tab[]) => {
    tabsRef.current = next
    setTabs(next)
  }, [])
  const setActive = useCallback((id: string | null) => {
    activeRef.current = id
    setActiveId(id)
  }, [])

  const open = useCallback((route: string, init: TabInit | null = null) => {
    const key = init?.file ? `${init.file.name}|${init.file.size}|${init.file.lastModified}` : undefined
    // the same file is already open: go back to it instead of duplicating the tab
    const dup = key ? tabsRef.current.find((x) => x.key === key) : undefined
    if (dup) { setActive(dup.id); return dup.id }
    if (init?.file) void addRecent(init.file, route)
    const id = `tab-${++counter}`
    const tab: Tab = { id, route, title: '', hasContent: false, dirty: false, init, recovered: !!init?.recovered, origin: init?.newBlank ? 'create' : 'edit', key }
    const list = tabsRef.current
    // an empty tab of the same editor is reused (replaced in place) rather than piling up
    const empty = init ? list.findIndex((x) => x.route === route && !x.hasContent && !x.init) : -1
    if (empty >= 0) {
      forget(list[empty]!.id)
      setTabsSync(list.map((x, i) => (i === empty ? tab : x)))
    } else setTabsSync([...list, tab])
    setActive(id)
    return id
  }, [setTabsSync, setActive])

  const activate = useCallback((id: string) => {
    if (tabsRef.current.some((x) => x.id === id)) setActive(id)
  }, [setActive])

  const patch = useCallback((id: string, p: Partial<Pick<Tab, 'title' | 'hasContent' | 'dirty'>>) => {
    const cur = tabsRef.current.find((x) => x.id === id)
    if (!cur || Object.entries(p).every(([k, v]) => (cur as unknown as Record<string, unknown>)[k] === v)) return
    setTabsSync(tabsRef.current.map((x) => (x.id === id ? { ...x, ...p } : x)))
  }, [setTabsSync])

  const clearInit = useCallback((id: string) => {
    const cur = tabsRef.current.find((x) => x.id === id)
    if (cur?.init) setTabsSync(tabsRef.current.map((x) => (x.id === id ? { ...x, init: null } : x)))
  }, [setTabsSync])

  const registerSaver = useCallback((id: string, fn: Saver | null) => {
    if (fn) savers.current.set(id, fn)
    else savers.current.delete(id)
  }, [])

  const saveProject = useCallback(async (id: string, opts?: { saveAs?: boolean }): Promise<boolean> => {
    if (saving.current.has(id)) return false
    // a field being typed in (cell, title, text box) commits its value when it loses the focus
    const focused = document.activeElement as HTMLElement | null
    if (focused && /^(INPUT|TEXTAREA)$/.test(focused.tagName)) focused.blur()
    const saver = savers.current.get(id)
    if (!saver) return false
    saving.current.add(id)
    try {
      const bridge = (window as unknown as {
        edavio?: { files?: {
          saveProject?: (o: { filename: string; data: string; filePath?: string; saveAs?: boolean }) => Promise<boolean | { ok: boolean; filePath?: string }>
        } }
      }).edavio?.files
      const tab = tabsRef.current.find((x) => x.id === id)
      const existing = opts?.saveAs ? undefined : handles.current.get(id)
      // Open Save As in the same turn as Ctrl+S, before any await, so the browser still treats it as a user gesture.
      const showSaveFilePicker = (window as Window & {
        showSaveFilePicker?: (opts: { suggestedName?: string; types?: { description?: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>
      }).showSaveFilePicker
      let picked: FileSystemFileHandle | undefined
      if (!bridge?.saveProject && !existing && showSaveFilePicker) {
        try {
          picked = await showSaveFilePicker({
            suggestedName: projectFilename(tab?.title),
            types: [{ description: 'Edavio', accept: { 'application/octet-stream': ['.edavio'] } }],
          })
        } catch (e) {
          if ((e as DOMException)?.name === 'AbortError') return false
        }
      }
      const version = saver.version()
      const p = await saver.project()
      const saved = () => { saver.markSaved(version); void dropSnapshot(id); return true }
      const filename = projectFilename(p.title)
      const data = JSON.stringify(p)
      if (bridge?.saveProject) {
        const res = await bridge.saveProject({ filename, data, filePath: locations.current.get(id), saveAs: !!opts?.saveAs })
        const ok = typeof res === 'boolean' ? res : !!res?.ok
        if (typeof res !== 'boolean' && res?.ok && res.filePath) locations.current.set(id, res.filePath)
        return ok && saved()
      }
      const blob = projectBlob(p)
      if (picked) {
        await writeProjectHandle(picked, blob)
        handles.current.set(id, picked)
        return saved()
      }
      if (existing) {
        try {
          await writeProjectHandle(existing, blob)
          return saved()
        } catch (e) {
          if ((e as DOMException)?.name === 'AbortError') return false
        }
      }
      downloadFile(blob, filename)
      return saved()
    } catch (e) {
      console.error('[workspace] save:', e)
      notify(t('workspace.saveError'))
      return false
    } finally {
      saving.current.delete(id)
    }
  }, [notify, t])

  const markExported = useCallback((id: string) => {
    const saver = savers.current.get(id)
    if (!saver) return
    saver.markSaved(saver.version())
    void dropSnapshot(id)
  }, [])

  /** Drag and drop in the tab bar: put `id` before tab `before` (or last when null). */
  const moveTab = useCallback((id: string, before: string | null) => {
    const list = tabsRef.current
    const tab = list.find((x) => x.id === id)
    if (!tab || id === before) return
    const rest = list.filter((x) => x.id !== id)
    const at = before ? rest.findIndex((x) => x.id === before) : rest.length
    rest.splice(at < 0 ? rest.length : at, 0, tab)
    setTabsSync(rest)
  }, [setTabsSync])

  const doClose = useCallback((id: string) => {
    const list = tabsRef.current
    const idx = list.findIndex((x) => x.id === id)
    if (idx < 0) return
    const next = list.filter((x) => x.id !== id)
    forget(id)
    void dropSnapshot(id)
    setTabsSync(next)
    if (activeRef.current === id) {
      const neighbour = next[Math.min(idx, next.length - 1)]
      setActive(neighbour?.id ?? null)
      if (onEditor.current) navigate(neighbour ? neighbour.route : '/edit')
    }
  }, [navigate, setActive, setTabsSync])

  const requestClose = useCallback((id: string) => {
    const tab = tabsRef.current.find((x) => x.id === id)
    if (!tab) return
    if (tab.dirty) setClosing(id)
    else doClose(id)
  }, [doClose])

  const closeMany = useCallback((ids: string[]) => {
    const targets = tabsRef.current.filter((x) => ids.includes(x.id))
    if (!targets.length) return
    if (targets.some((x) => x.dirty) && !window.confirm(t('workspace.closeManyConfirm', { count: targets.filter((x) => x.dirty).length }))) return
    const keep = tabsRef.current.filter((x) => !ids.includes(x.id))
    for (const x of targets) { forget(x.id); void dropSnapshot(x.id) }
    setTabsSync(keep)
    if (activeRef.current && ids.includes(activeRef.current)) {
      const next = keep[keep.length - 1]
      setActive(next?.id ?? null)
      if (onEditor.current) navigate(next ? next.route : '/edit')
    }
  }, [navigate, setActive, setTabsSync, t])

  const openProjectFile = useCallback(async (file: File, origin?: FileOrigin) => {
    const project = await readProject(file)
    let loc = origin?.path || ''
    if (!loc) {
      const remember = (window as unknown as { edavio?: { files?: { rememberFile?: (f: File) => Promise<string> } } }).edavio?.files?.rememberFile
      if (remember) { try { loc = await remember(file) } catch { loc = '' } }
    }
    // the same project is already open: two tabs writing to one file would overwrite each other
    const already = loc ? [...locations.current].find(([, l]) => l === loc)?.[0] : undefined
    if (already && tabsRef.current.some((x) => x.id === already)) {
      setActive(already)
      navigate(KIND_ROUTE[project.kind])
      return
    }
    const id = open(KIND_ROUTE[project.kind], { project })
    if (loc) locations.current.set(id, loc)
    else if (origin?.handle) handles.current.set(id, origin.handle)
    navigate(KIND_ROUTE[project.kind])
  }, [navigate, open, setActive])

  const openFile = useCallback(async (file: File, origin?: FileOrigin) => {
    if (isProjectFile(file)) {
      try { await openProjectFile(file, origin) } catch { notify(t('workspace.projectError')) }
      return
    }
    const route = routeForFile(file.name)
    if (!route) { notify(t('workspace.unsupported', { name: file.name })); return }
    open(route, { file })
    navigate(route)
  }, [navigate, notify, open, openProjectFile, t])

  // autosave: snapshot of every open document with content, restorable after a crash or an unexpected quit
  const [recoverable, setRecoverable] = useState<ProjectFile[]>([])
  useEffect(() => {
    void listSnapshots().then(setRecoverable)
  }, [])
  useEffect(() => {
    // only unsaved work, and only when it changed since the previous round
    const last = new Map<string, readonly unknown[]>()
    const snap = async () => {
      for (const x of tabsRef.current) {
        const saver = savers.current.get(x.id)
        if (!x.hasContent || !saver) continue
        if (!x.dirty) { if (last.delete(x.id)) await dropSnapshot(x.id); continue }
        const version = saver.version()
        const prev = last.get(x.id)
        if (prev && sameVersion(prev, version)) continue
        try {
          await saveSnapshot(x.id, await saver.project())
          last.set(x.id, version)
        } catch { /* editor busy: next round */ }
      }
    }
    const k = setInterval(() => void snap(), 20000)
    return () => clearInterval(k)
  }, [])

  const restoreAll = useCallback(async () => {
    const list = recoverable
    setRecoverable([])
    await clearSnapshots()
    for (const project of list) void saveSnapshot(open(KIND_ROUTE[project.kind], { project, recovered: true }), project)
    if (list.length) navigate(KIND_ROUTE[list[list.length - 1]!.kind])
  }, [recoverable, navigate, open])
  const discardAll = useCallback(() => { setRecoverable([]); void clearSnapshots() }, [])

  // Ctrl+S saves the active document where it already lives; otherwise Save As. Ctrl+Shift+S always asks.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return
      // the address is checked too: it changes a moment before the page is redrawn
      const here = window.location.hash.replace(/^#/, '').split('?')[0]
      const id = onEditor.current && tabsRef.current.some((x) => x.route === here) ? activeRef.current : null
      const tab = id ? tabsRef.current.find((x) => x.id === id) : undefined
      if (!id || !tab?.hasContent || !savers.current.has(id)) return
      e.preventDefault()
      e.stopPropagation()
      void saveProject(id, { saveAs: e.shiftKey })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [saveProject])

  // browser / window close
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (tabsRef.current.some((x) => x.dirty)) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [])

  const value = useMemo<Workspace>(
    () => ({ tabs, activeId, open, activate, requestClose, closeMany, patch, registerSaver, clearInit, moveTab, saveProject, openProjectFile, openFile, markExported, notify, tabsRef, activeRef }),
    [tabs, activeId, open, activate, requestClose, closeMany, patch, registerSaver, clearInit, moveTab, saveProject, openProjectFile, openFile, markExported, notify],
  )

  const closingTab = tabs.find((x) => x.id === closing)
  useEffect(() => {
    if (!closing) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setClosing(null) } }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [closing])

  return (
    <Ctx.Provider value={value}>
      {children}
      {toast && (
        <div role="alert" className="fixed bottom-6 left-1/2 z-[210] flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-text-primary)] shadow-xl">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} aria-label={t('shortcuts.close')} className="shrink-0 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"><X className="size-4" /></button>
        </div>
      )}
      {recoverable.length > 0 && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 p-4">
          <div role="alertdialog" aria-modal="true" aria-labelledby="ws-rec-title" className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-2xl">
            <h2 id="ws-rec-title" className="text-base font-semibold text-[var(--color-text-primary)]">{t('workspace.recoverTitle')}</h2>
            <p className="mt-2 text-sm text-[var(--color-text-secondary)]">{t('workspace.recoverBody', { count: recoverable.length })}</p>
            <ul className="mt-3 max-h-40 list-disc space-y-0.5 overflow-auto pl-5 text-sm text-[var(--color-text-secondary)]">
              {recoverable.map((p, i) => <li key={i}>{p.title || t('workspace.untitled')} <span className="text-xs text-[var(--color-text-tertiary)]">· {new Date(p.savedAt).toLocaleString()}</span></li>)}
            </ul>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={discardAll}>{t('workspace.recoverDiscard')}</Button>
              <Button size="sm" autoFocus onClick={() => void restoreAll()}>{t('workspace.recoverRestore')}</Button>
            </div>
          </div>
        </div>
      )}
      {closingTab && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 p-4" onMouseDown={() => setClosing(null)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="ws-close-title" onMouseDown={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-2xl">
            <h2 id="ws-close-title" className="text-base font-semibold text-[var(--color-text-primary)]">{t('workspace.closeTitle')}</h2>
            <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
              {t('workspace.closeBody', { name: closingTab.title || t('workspace.untitled') })}
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button variant="secondary" size="sm" autoFocus onClick={() => setClosing(null)}>{t('workspace.no')}</Button>
              {savers.current.has(closingTab.id) && (
                <Button variant="outline" size="sm" onClick={() => { void saveProject(closingTab.id).then((ok) => { if (ok) { doClose(closingTab.id); setClosing(null) } }) }}>
                  {t('workspace.saveAndClose')}
                </Button>
              )}
              <Button variant="danger" size="sm" onClick={() => { doClose(closingTab.id); setClosing(null) }}>{t('workspace.yes')}</Button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}
