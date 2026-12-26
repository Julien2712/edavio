import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useWorkspace } from '@/workspace/WorkspaceContext'
import { matches } from '@/workspace/shortcuts'
import { isEditorRoute } from '@/workspace/WorkspaceHost'

/** Tab shortcuts (close, previous, next). */
export function GlobalShortcuts() {
  const ws = useWorkspace()
  const navigate = useNavigate()
  const onEditor = isEditorRoute(useLocation().pathname)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tabs = ws.tabsRef.current
      if (!tabs.length) return
      const i = tabs.findIndex((t) => t.id === ws.activeRef.current)
      if (matches(e, 'closeTab') && i >= 0 && onEditor) { e.preventDefault(); ws.requestClose(tabs[i]!.id) }
      else if (matches(e, 'prevTab') || matches(e, 'nextTab')) {
        e.preventDefault()
        // from Home and the other pages, come back to the current tab first
        const step = !onEditor ? 0 : matches(e, 'nextTab') ? 1 : -1
        const t = tabs[(Math.max(i, 0) + step + tabs.length) % tabs.length]!
        ws.activate(t.id); navigate(t.route)
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [ws, navigate, onEditor])
  return null
}
