import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Header } from './Header'
import { CommandPalette } from './CommandPalette'
import { DropOpen } from './DropOpen'
import { ExternalOpen } from './ExternalOpen'
import { GlobalShortcuts } from './GlobalShortcuts'
import { ShortcutsHelp } from './ShortcutsHelp'
import { UpdateNotice } from './UpdateNotice'
import { ToolRegistry } from '@/core/tools/registry'
import { isProjectFile, routeForFile } from '@/workspace/project'
import { addRecent } from '@/workspace/recent'
import { WorkspaceProvider } from '@/workspace/WorkspaceContext'
import { TabBar, WorkspaceHost, isEditorRoute } from '@/workspace/WorkspaceHost'

function PageLoader() {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="size-8 animate-spin rounded-full border-2 border-[var(--color-border)] border-t-[var(--color-accent)]" />
        <p className="text-sm text-[var(--color-text-tertiary)]">{t('a11y.loading')}</p>
      </div>
    </div>
  )
}

export function AppShell() {
  const { pathname } = useLocation()
  const editor = isEditorRoute(pathname)
  // files opened from an editor or reader through its own "Open" button join the recent list
  useEffect(() => {
    const tool = ToolRegistry.getByRoute(pathname)
    if (!tool || (tool.section !== 'edit' && tool.section !== 'read')) return
    const h = (e: Event) => {
      const el = e.target as HTMLInputElement
      if (el?.tagName === 'INPUT' && el.type === 'file') {
        // an image picked to be inserted in a document is not an opened document
        const f = el.files?.[0]
        if (f && (tool.section === 'read' || isProjectFile(f) || routeForFile(f.name) === pathname)) void addRecent(f, pathname)
      }
    }
    document.addEventListener('change', h, true)
    return () => document.removeEventListener('change', h, true)
  }, [pathname])
  return (
    <WorkspaceProvider>
      <div className="flex h-dvh flex-col overflow-hidden bg-[var(--color-surface)]">
        <Header />
        <UpdateNotice />
        <TabBar />
        <main className={editor ? 'hidden' : 'flex min-h-0 flex-1 flex-col overflow-y-auto'}>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
        <WorkspaceHost visible={editor} />
        <CommandPalette />
        <DropOpen />
        <ExternalOpen />
        <GlobalShortcuts />
        <ShortcutsHelp />
      </div>
    </WorkspaceProvider>
  )
}
