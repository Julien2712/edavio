import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'

const MOD = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? '⌘' : 'Ctrl'

const GROUPS: { key: string; items: { keys: string[]; label: string }[] }[] = [
  { key: 'general', items: [
    { keys: ['?'], label: 'help' },
    { keys: [MOD, 'K'], label: 'palette' },
    { keys: ['Esc'], label: 'close' },
  ] },
  { key: 'editing', items: [
    { keys: [MOD, 'S'], label: 'save' },
    { keys: [MOD, 'Z'], label: 'undo' },
    { keys: [MOD, 'Shift', 'Z'], label: 'redo' },
    { keys: [MOD, 'C / V / X'], label: 'clipboard' },
    { keys: [MOD, 'F'], label: 'find' },
  ] },
  { key: 'workspace', items: [
    { keys: ['Mouse 3'], label: 'closeTab' },
    { keys: ['Drag & drop'], label: 'dropOpen' },
  ] },
]

const isTyping = (el: EventTarget | null) => {
  const e = el as HTMLElement | null
  return !!e && (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' || e.tagName === 'SELECT' || e.isContentEditable)
}

/** Press "?" anywhere (outside text fields) to list keyboard shortcuts. */
export function ShortcutsHelp() {
  const { t } = useTranslation()
  const tx = t as unknown as (k: string) => string
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !isTyping(e.target)) { e.preventDefault(); setOpen((o) => !o) }
      else if (e.key === 'Escape') setOpen(false)
    }
    const ev = () => setOpen(true)
    window.addEventListener('keydown', k)
    window.addEventListener('edavio:shortcuts', ev)
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('edavio:shortcuts', ev) }
  }, [])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label={tx('shortcuts.title')} className="max-h-[85vh] w-full max-w-md overflow-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">{tx('shortcuts.title')}</h2>
          <button onClick={() => setOpen(false)} aria-label={tx('shortcuts.close')} className="rounded p-1 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-sunken)]"><X className="size-4" /></button>
        </div>
        {GROUPS.map((g) => (
          <section key={g.key} className="mb-3 last:mb-0">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{tx(`shortcuts.groups.${g.key}`)}</h3>
            <ul className="divide-y divide-[var(--color-border)]">
              {g.items.map((i) => (
                <li key={i.label} className="flex items-center justify-between py-1.5 text-sm">
                  <span>{tx(`shortcuts.items.${i.label}`)}</span>
                  <span className="flex gap-1">{i.keys.map((k) => <kbd key={k} className="rounded border border-[var(--color-border)] bg-[var(--color-surface-sunken)] px-1.5 py-0.5 text-xs">{k}</kbd>)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
