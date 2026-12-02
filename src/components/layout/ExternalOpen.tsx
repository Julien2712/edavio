import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { isProjectFile } from '@/workspace/project'
import { useWorkspace } from '@/workspace/WorkspaceContext'
import { ROUTES } from './DropOpen'

interface Incoming { name: string; data: Uint8Array; path?: string }
interface Bridge { files?: { pending: () => Promise<Incoming[]>; onOpen: (cb: (i: Incoming[]) => void) => () => void } }

/** Desktop app: files opened with Edavio from the system (double click, "Open with…") land in the right editor. */
export function ExternalOpen() {
  const navigate = useNavigate()
  const ws = useWorkspace()
  useEffect(() => {
    const bridge = (window as unknown as { edavio?: Bridge }).edavio?.files
    if (!bridge) return
    const handle = (items: Incoming[]) => {
      for (const it of items) {
        const file = new File([it.data as BlobPart], it.name)
        if (isProjectFile(file)) { void ws.openProjectFile(file, it.path ? { path: it.path } : undefined); continue }
        const route = ROUTES.find(([re]) => re.test(it.name))?.[1]
        if (route) navigate(route, { state: { file } })
      }
    }
    const off = bridge.onOpen(handle)
    void bridge.pending().then(handle)
    return off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}
