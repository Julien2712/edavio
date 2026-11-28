import { useEffect, useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

type Theme = 'system' | 'light' | 'dark'
const KEY = 'edavio-theme'

function read(): Theme {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system' } catch { return 'system' }
}
function apply(t: Theme) {
  const root = document.documentElement
  if (t === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', t)
  try { if (t === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, t) } catch { /* private mode */ }
}

export function ThemeSwitcher() {
  const { t } = useTranslation()
  const [theme, setTheme] = useState<Theme>(read)
  useEffect(() => apply(theme), [theme])
  const dark = theme === 'dark' || (theme === 'system' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches)
  const items: [Theme, typeof Sun, string][] = [['system', Monitor, t('theme.system')], ['light', Sun, t('theme.light')], ['dark', Moon, t('theme.dark')]]
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('theme.label')} title={t('theme.label')} className="shrink-0">
          {dark ? <Moon className="size-4" /> : <Sun className="size-4" />}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-40 overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-lg shadow-black/10">
          {items.map(([id, Icon, label]) => (
            <DropdownMenu.Item key={id} onSelect={() => setTheme(id)} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none transition-colors data-highlighted:bg-[var(--color-surface-raised)]">
              <Icon className="size-4 text-[var(--color-text-secondary)]" aria-hidden />
              <span className="flex-1">{label}</span>
              {theme === id && <Check className="size-3.5 text-[var(--color-accent)]" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
