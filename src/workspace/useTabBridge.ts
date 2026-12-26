import { useCallback, useContext, useEffect, useRef } from 'react'
import { TabIdContext, sameVersion, useWorkspace } from './WorkspaceContext'
import type { ProjectFile } from './project'

const NEVER_SAVED: readonly unknown[] = [Symbol('never saved')]

/**
 * Connects an editor to its workspace tab: title, "has content" flag, unsaved-work dot
 * and the project serializer used for .edavio files.
 *
 * `version` lists the immutable values that make up the content (state objects, a counter…).
 * The document is dirty when they differ from the ones captured at the last save or at opening,
 * so undoing back to the saved state clears the dot, and edits made while a save runs keep it.
 */
export function useTabBridge(opts: { hasContent: boolean; title?: string; version: readonly unknown[]; getProject: () => Promise<ProjectFile> | ProjectFile }) {
  const id = useContext(TabIdContext)
  const ws = useWorkspace()
  const optsRef = useRef(opts)
  optsRef.current = opts
  const baseline = useRef<readonly unknown[] | null>(null)

  useEffect(() => {
    if (id) ws.patch(id, { hasContent: opts.hasContent, ...(opts.title ? { title: opts.title } : {}) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, opts.hasContent, opts.title])

  const refresh = useCallback(() => {
    if (!id) return
    const { hasContent, version } = optsRef.current
    // what a document looks like when it finishes loading is the reference, not an edit
    if (!hasContent) baseline.current = null
    else baseline.current ??= ws.tabsRef.current.find((x) => x.id === id)?.recovered ? NEVER_SAVED : version
    ws.patch(id, { dirty: hasContent && !sameVersion(version, baseline.current!) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(refresh, [refresh, opts.hasContent, ...opts.version])

  useEffect(() => {
    if (!id) return
    ws.registerSaver(id, {
      project: () => optsRef.current.getProject(),
      version: () => optsRef.current.version,
      markSaved: (v) => { baseline.current = v; refresh() },
    })
    return () => ws.registerSaver(id, null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, refresh])

  return {
    saveProject: () => (id ? ws.saveProject(id) : Promise.resolve(false)),
    openProjectFile: ws.openProjectFile,
    markExported: () => { if (id) ws.markExported(id) },
    newElsewhere: () => { const route = ws.tabsRef.current.find((x) => x.id === id)?.route; if (route) ws.open(route, { newBlank: true }) },
    /** A tab that already holds a document never gets it replaced: the file opens in its own tab. */
    openElsewhere: (file: File) => {
      if (!optsRef.current.hasContent) return false
      void ws.openFile(file)
      return true
    },
  }
}
