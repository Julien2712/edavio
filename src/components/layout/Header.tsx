import { formatCombo, getBinding, useBindingVersion } from '@/workspace/shortcuts'
import { useWorkspace } from '@/workspace/WorkspaceContext'
import { Home, Lock, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import { TOOL_SECTIONS } from '@/core/tools/types'
import { ToolRegistry } from '@/tools'
import { cn } from '@/lib/utils'
import { LanguageSwitcher } from './LanguageSwitcher'
import { ThemeSwitcher } from './ThemeSwitcher'

export function Header() {
  useBindingVersion()
  const ws = useWorkspace()
  const { t } = useTranslation()
  const { pathname } = useLocation()

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-surface)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-12 max-w-7xl items-center gap-5 px-4 sm:px-6">
        <Link
          to="/"
          aria-label={t('app.name')}
          title={t('app.name')}
          className={cn(
            'shrink-0 rounded-md p-1.5 transition-colors',
            pathname === '/'
              ? 'bg-[var(--color-surface-sunken)] text-[var(--color-text-primary)]'
              : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
          )}
        >
          <Home className="size-4" aria-hidden />
        </Link>

        <span className="h-4 w-px bg-[var(--color-border)]" aria-hidden />

        <nav className="flex flex-1 items-center gap-0.5 overflow-x-auto" aria-label="Sections">
          {TOOL_SECTIONS.map((section) => {
            const tools = ToolRegistry.list().filter((tool) => tool.section === section && tool.component)
            const first = tools[0]
            if (section !== 'create' && !first) return null
            const to = section === 'create' ? '/create' : section === 'edit' ? '/edit' : first!.route
            // On an editor route, the section is the one the open tab came from (Create or Edit)
            const onEditor = ToolRegistry.list().some((tool) => tool.section === 'edit' && pathname.startsWith(tool.route))
            const origin = ws.tabs.find((x) => x.id === ws.activeId)?.origin ?? 'edit'
            const active =
              section === 'create' || section === 'edit'
                ? onEditor
                  ? origin === section
                  : pathname.startsWith(section === 'create' ? '/create' : '/edit')
                : tools.some((tool) => pathname.startsWith(tool.route))
            return (
              <Link
                key={section}
                to={to}
                className={cn(
                  'whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] transition-colors',
                  active
                    ? 'bg-[var(--color-surface-sunken)] font-medium text-[var(--color-text-primary)]'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
                )}
              >
                {t(`sections.${section}`)}
              </Link>
            )
          })}
        </nav>

        <span
          className="hidden shrink-0 items-center gap-1.5 text-xs text-[var(--color-text-tertiary)] md:inline-flex"
          title={t('privacy.local')}
        >
          <Lock className="size-3 shrink-0" aria-hidden />
          {t('privacy.localShort')}
        </span>

        <button type="button" onClick={() => window.dispatchEvent(new Event('edavio:palette'))} title={formatCombo(getBinding('palette')).join("+")} aria-label={t('palette.title')}
          className="hidden h-8 items-center gap-2 rounded-lg border border-[var(--color-border)] px-2.5 text-xs text-[var(--color-text-tertiary)] transition-colors hover:text-[var(--color-text-primary)] md:inline-flex">
          <Search className="size-3.5" aria-hidden />{t('palette.short')}<kbd className="rounded bg-[var(--color-surface-sunken)] px-1 text-[10px]">{formatCombo(getBinding('palette')).join(' ')}</kbd>
        </button>
        <ThemeSwitcher />
        <LanguageSwitcher />
      </div>
    </header>
  )
}
