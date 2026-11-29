import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWorkspace } from '@/workspace/WorkspaceContext'
import { matches } from '@/workspace/shortcuts'

/** Tab shortcuts (close, previous, next). */
export function GlobalShortcuts() {
  const ws = useWorkspace()
  const navigate = useNavigate()
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tabs = ws.tabsRef.current
      if (!tabs.length) return
      const i = tabs.findIndex((t) => t.id === ws.activeRef.current)
      if (matches(e, 'closeTab') && i >= 0) { e.preventDefault(); ws.requestClose(tabs[i]!.id) }
      else if (matches(e, 'prevTab') || matches(e, 'nextTab')) {
        e.preventDefault()
        const t = tabs[(Math.max(i, 0) + (matches(e, 'nextTab') ? 1 : -1) + tabs.length) % tabs.length]!
        ws.activate(t.id); navigate(t.route)
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [ws, navigate])
  return null
}
