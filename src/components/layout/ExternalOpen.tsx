import { useEffect } from 'react'
import { useWorkspace } from '@/workspace/WorkspaceContext'

interface Incoming { name: string; data: Uint8Array; path?: string; modified?: number }
interface Bridge { files?: { pending: () => Promise<Incoming[]>; onOpen: (cb: (i: Incoming[]) => void) => () => void } }

/** Desktop app: files opened with Edavio from the system (double click, "Open with…") land in the right editor. */
export function ExternalOpen() {
  const ws = useWorkspace()
  useEffect(() => {
    const bridge = (window as unknown as { edavio?: Bridge }).edavio?.files
    if (!bridge) return
    const handle = async (items: Incoming[]) => {
      // the real modification date lets the workspace recognise a file that is already open
      for (const it of items) await ws.openFile(new File([it.data as BlobPart], it.name, { lastModified: it.modified }), it.path ? { path: it.path } : undefined)
    }
    const off = bridge.onOpen((items) => void handle(items))
    void bridge.pending().then(handle)
    return off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}
