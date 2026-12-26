import { Suspense, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ToolRegistry } from '@/tools'
import { TabIdContext, useWorkspace, type TabInit } from './WorkspaceContext'
import { TabRouteContext } from './tabRouter'
import { TabActiveContext } from './tabActive'

export const isEditorRoute = (pathname: string) => ToolRegistry.list().some((t) => t.section === 'edit' && t.component && t.route === pathname)

/** Rendered as the outlet content of an editor route: turns navigation into tabs. */
export function EditorEntry({ route }: { route: string }) {
  const ws = useWorkspace()
  const location = useLocation()
  const navigate = useNavigate()
  const handled = useRef<string | null>(null)
  useEffect(() => {
    if (handled.current === location.key) return
    handled.current = location.key
    const st = location.state as TabInit | null
    if (st && (st.file || st.newBlank || st.project)) {
      ws.open(route, st)
      navigate(location.pathname, { replace: true, state: null })
      return
    }
    const tabs = ws.tabsRef.current
    const active = tabs.find((x) => x.id === ws.activeRef.current)
    if (active?.route === route) return
    const existing = [...tabs].reverse().find((x) => x.route === route)
    if (existing) ws.activate(existing.id)
    else ws.open(route, null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, location.state])
  return null
}

const KIND_TONE: Record<string, { text: string; bar: string }> = {
  '/pdf/edit': { text: 'text-red-500', bar: 'bg-red-500' },
  '/documents/edit': { text: 'text-sky-500', bar: 'bg-sky-500' },
  '/spreadsheets/edit': { text: 'text-emerald-500', bar: 'bg-emerald-500' },
  '/presentations/edit': { text: 'text-orange-500', bar: 'bg-orange-500' },
}

export function TabBar() {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const navigate = useNavigate()
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // keep the active tab visible when many are open
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [ws.activeId, ws.tabs.length])
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('click', close); window.addEventListener('keydown', key); window.addEventListener('blur', close)
    return () => { window.removeEventListener('click', close); window.removeEventListener('keydown', key); window.removeEventListener('blur', close) }
  }, [menu])

  if (!ws.tabs.length) return null

  // same title in several tabs: number them so they can be told apart
  const counts = new Map<string, number>()
  const seen = new Map<string, number>()
  for (const x of ws.tabs) { const k = `${x.route}|${x.title}`; counts.set(k, (counts.get(k) ?? 0) + 1) }
  const label = (x: (typeof ws.tabs)[number]) => {
    const base = x.title || t('workspace.untitled')
    const k = `${x.route}|${x.title}`
    if ((counts.get(k) ?? 0) < 2) return base
    const n = (seen.get(k) ?? 0) + 1
    seen.set(k, n)
    return `${base} (${n})`
  }

  const menuIdx = menu ? ws.tabs.findIndex((x) => x.id === menu.id) : -1
  const items: { label: string; run: () => void; disabled?: boolean }[] = menu ? [
    { label: t('workspace.closeTab'), run: () => ws.requestClose(menu.id) },
    { label: t('workspace.closeOthers'), disabled: ws.tabs.length < 2, run: () => ws.closeMany(ws.tabs.filter((x) => x.id !== menu.id).map((x) => x.id)) },
    { label: t('workspace.closeRight'), disabled: menuIdx >= ws.tabs.length - 1, run: () => ws.closeMany(ws.tabs.slice(menuIdx + 1).map((x) => x.id)) },
    { label: t('workspace.moveLeft'), disabled: menuIdx <= 0, run: () => ws.moveTab(menu.id, ws.tabs[menuIdx - 1]!.id) },
    { label: t('workspace.moveRight'), disabled: menuIdx >= ws.tabs.length - 1, run: () => ws.moveTab(menu.id, ws.tabs[menuIdx + 2]?.id ?? null) },
    { label: t('workspace.closeAll'), run: () => ws.closeMany(ws.tabs.map((x) => x.id)) },
  ] : []

  return (
    <div className="flex h-10 shrink-0 items-end border-b border-[var(--color-border)] bg-[var(--color-surface-sunken)] px-2">
      <div ref={listRef} role="tablist" aria-label={t('workspace.tabs')} onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-edavio-tab')) e.preventDefault() }} onDrop={(e) => { const id = e.dataTransfer.getData('application/x-edavio-tab'); if (id && e.target === e.currentTarget) ws.moveTab(id, null) }} className="flex min-w-0 flex-1 items-end gap-0.5 overflow-x-auto">
        {ws.tabs.map((tab) => {
          const tool = ToolRegistry.getByRoute(tab.route)
          const Icon = tool?.icon
          const tone = KIND_TONE[tab.route]
          const active = tab.id === ws.activeId
          return (
            <div key={tab.id} role="tab" aria-selected={active} draggable onContextMenu={(e) => { e.preventDefault(); setMenu({ id: tab.id, x: e.clientX, y: e.clientY }) }} onDragStart={(e) => { e.dataTransfer.setData('application/x-edavio-tab', tab.id); e.dataTransfer.effectAllowed = 'move' }} onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-edavio-tab')) e.preventDefault() }} onDrop={(e) => { const id = e.dataTransfer.getData('application/x-edavio-tab'); if (id) { e.preventDefault(); ws.moveTab(id, tab.id) } }} onMouseDown={(e) => { if (e.button === 1) e.preventDefault() }} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); ws.requestClose(tab.id) } }}
              className={cn('group relative flex h-9 w-44 min-w-[7rem] shrink-0 items-center gap-1.5 overflow-hidden rounded-t-lg border border-b-0 pl-3 pr-1 text-xs transition-colors',
                active ? 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)]' : 'border-transparent text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-raised)]')}>
              {active && <span aria-hidden className={cn('absolute inset-x-0 top-0 h-0.5', tone?.bar ?? 'bg-[var(--color-accent)]')} />}
              <button type="button" title={label(tab)} className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left" onClick={() => { ws.activate(tab.id); navigate(tab.route) }}>
                {Icon && <Icon className={cn('size-4 shrink-0', tone?.text)} aria-hidden />}
                <span className="truncate font-medium">{label(tab)}</span>
              </button>
              {tab.dirty && <span title={t('workspace.unsaved')} aria-label={t('workspace.unsaved')} className="size-1.5 shrink-0 rounded-full bg-[var(--color-accent)] group-hover:hidden" />}
              <button type="button" aria-label={t('workspace.closeTab')} title={t('workspace.closeTab')} onClick={() => ws.requestClose(tab.id)}
                className={cn('flex size-5 shrink-0 items-center justify-center rounded hover:bg-[var(--color-border)]', !active && 'opacity-0 focus:opacity-100 group-hover:opacity-100')}>
                <X className="size-3" />
              </button>
            </div>
          )
        })}
      </div>
      <button type="button" aria-label={t('workspace.newTab')} title={t('workspace.newTab')} onClick={() => navigate('/create')}
        className="mb-1 ml-1 flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-text-primary)]">
        <Plus className="size-4" />
      </button>
      {menu && (
        <div role="menu" style={{ left: Math.min(menu.x, window.innerWidth - 220), top: menu.y }} className="fixed z-[150] w-52 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-xl">
          {items.map((it) => (
            <button key={it.label} role="menuitem" type="button" disabled={it.disabled} onClick={() => it.run()}
              className="block w-full rounded px-2.5 py-1.5 text-left text-xs text-[var(--color-text-primary)] hover:bg-[var(--color-surface-raised)] disabled:opacity-40 disabled:hover:bg-transparent">{it.label}</button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Keeps every open editor mounted (so switching tabs never loses work) and shows the active one. */
export function WorkspaceHost({ visible }: { visible: boolean }) {
  const ws = useWorkspace()
  return (
    <>
      {ws.tabs.map((tab) => {
        const Component = ToolRegistry.getByRoute(tab.route)?.component
        if (!Component) return null
        const shown = visible && tab.id === ws.activeId
        return (
          <div key={tab.id} className={cn('min-h-0 flex-1 flex-col overflow-y-auto', shown ? 'flex' : 'hidden')}>
            <TabIdContext.Provider value={tab.id}>
              <TabRouteContext.Provider value={{ route: tab.route, state: tab.init, clear: () => ws.clearInit(tab.id) }}>
                <TabActiveContext.Provider value={shown}>
                  <Suspense fallback={null}>
                    <Component />
                  </Suspense>
                </TabActiveContext.Provider>
              </TabRouteContext.Provider>
            </TabIdContext.Provider>
          </div>
        )
      })}
    </>
  )
}
