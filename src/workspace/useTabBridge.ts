import { useContext, useEffect, useRef } from 'react'
import { TabIdContext, useWorkspace } from './WorkspaceContext'
import type { ProjectFile } from './project'

/**
 * Connects an editor to its workspace tab: title, "has content" flag (drives the close confirmation)
 * and the project serializer used for .edavio files.
 *
 * `version` is any value that changes every time the document's content changes (an undo-stack
 * length, a history index…). It drives the tab's unsaved-work dot: saving clears it centrally
 * (see WorkspaceContext.saveProject), the editor only has to report when something changed.
 */
export function useTabBridge(opts: { hasContent: boolean; title?: string; version?: number | string; getProject?: () => Promise<ProjectFile> | ProjectFile }) {
  const id = useContext(TabIdContext)
  const ws = useWorkspace()
  const getRef = useRef(opts.getProject)
  getRef.current = opts.getProject

  useEffect(() => {
    if (id) ws.patch(id, { hasContent: opts.hasContent, ...(opts.title ? { title: opts.title } : {}) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, opts.hasContent, opts.title])

  // A fresh document just loaded (or one got replaced in the same tab): whatever `version`
  // is at that moment is the baseline, not an edit, so it must not light up the dot. Only a
  // version that moves away from that baseline afterwards counts as a real change — using a
  // one-shot flag here would be wrong whenever the load itself doesn't change `version` (e.g.
  // a history index reset back to the same 0 it already was), since it would then stay armed
  // and silently swallow the user's very first real edit.
  const wasOpen = useRef(false)
  const baseline = useRef(opts.version)
  useEffect(() => {
    if (opts.hasContent && !wasOpen.current) baseline.current = opts.version
    wasOpen.current = opts.hasContent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.hasContent])

  useEffect(() => {
    if (!id || opts.version === undefined) return
    if (opts.version === baseline.current) return
    if (opts.hasContent) ws.patch(id, { dirty: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.version])

  useEffect(() => {
    if (!id) return
    ws.registerSaver(id, () => {
      if (!getRef.current) throw new Error('no project')
      return getRef.current()
    })
    return () => ws.registerSaver(id, null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  return {
    saveProject: () => (id ? ws.saveProject(id) : Promise.resolve(false)),
    openProjectFile: ws.openProjectFile,
  }
}
