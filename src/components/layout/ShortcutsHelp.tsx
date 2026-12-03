import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RotateCcw, X } from 'lucide-react'
import { DEFAULTS, comboOf, formatCombo, getBinding, isTypingTarget, matches, setBinding, useBindingVersion, type ShortcutId } from '@/workspace/shortcuts'

const MOD = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? '⌘' : 'Ctrl'

const FIXED: { key: string; note?: string; items: { keys: string[]; label: string }[] }[] = [
  { key: 'editing', items: [
    { keys: [MOD, 'S'], label: 'save' },
    { keys: [MOD, 'Shift', 'S'], label: 'saveAs' },
    { keys: [MOD, 'Z'], label: 'undo' },
    { keys: [MOD, 'Shift', 'Z'], label: 'redo' },
    { keys: [MOD, 'C / V / X'], label: 'clipboard' },
    { keys: [MOD, 'F'], label: 'find' },
  ] },
  { key: 'workspace', items: [{ keys: ['Mouse 3'], label: 'closeTabMouse' }, { keys: ['Drag & drop'], label: 'dropOpen' }] },
  { key: 'tools', note: 'toolsNote', items: [
    { keys: ['V'], label: 'toolSelect' },
    { keys: ['T'], label: 'toolText' },
    { keys: ['P'], label: 'toolDraw' },
    { keys: ['M'], label: 'toolRect' },
    { keys: ['L'], label: 'toolEllipse' },
    { keys: ['\\'], label: 'toolLine' },
    { keys: ['A'], label: 'toolDirect' },
    { keys: ['H'], label: 'toolHighlight' },
    { keys: ['E'], label: 'toolRedact' },
    { keys: ['I'], label: 'toolEyedropper' },
  ] },
]
const CUSTOM: ShortcutId[] = ['palette', 'help', 'closeTab', 'prevTab', 'nextTab']

/** Press the "help" shortcut ("?" by default) anywhere outside text fields to list and customise shortcuts. */
export function ShortcutsHelp() {
  const { t } = useTranslation()
  const tx = t as unknown as (k: string) => string
  const [open, setOpen] = useState(false)
  const [capturing, setCapturing] = useState<ShortcutId | null>(null)
  useBindingVersion()
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (capturing) {
        e.preventDefault(); e.stopPropagation()
        if (e.key === 'Escape') { setCapturing(null); return }
        const combo = comboOf(e)
        if (combo) { setBinding(capturing, combo); setCapturing(null) }
        return
      }
      if (matches(e, 'help') && !isTypingTarget(e.target)) { e.preventDefault(); setOpen((o) => !o) }
      else if (e.key === 'Escape') setOpen(false)
    }
    const ev = () => setOpen(true)
    window.addEventListener('keydown', k, true)
    window.addEventListener('edavio:shortcuts', ev)
    return () => { window.removeEventListener('keydown', k, true); window.removeEventListener('edavio:shortcuts', ev) }
  }, [capturing])
  if (!open) return null
  const kbd = 'rounded border border-[var(--color-border)] bg-[var(--color-surface-sunken)] px-1.5 py-0.5 text-xs'
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label={tx('shortcuts.title')} className="max-h-[85vh] w-full max-w-md overflow-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">{tx('shortcuts.title')}</h2>
          <button onClick={() => { setCapturing(null); setOpen(false) }} aria-label={tx('shortcuts.close')} className="rounded p-1 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-sunken)]"><X className="size-4" /></button>
        </div>
        <section className="mb-3">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{tx('shortcuts.groups.general')}</h3>
          <ul className="divide-y divide-[var(--color-border)]">
            {CUSTOM.map((id) => (
              <li key={id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                <span>{tx(`shortcuts.items.${id}`)}</span>
                <span className="flex items-center gap-1.5">
                  {getBinding(id) !== DEFAULTS[id] && <button type="button" title={tx('shortcuts.reset')} aria-label={tx('shortcuts.reset')} onClick={() => setBinding(id, null)} className="text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"><RotateCcw className="size-3.5" /></button>}
                  <button type="button" onClick={() => setCapturing(capturing === id ? null : id)} title={tx('shortcuts.change')} className="flex gap-1">
                    {capturing === id ? <kbd className={`${kbd} border-[var(--color-accent)] text-[var(--color-accent)]`}>{tx('shortcuts.press')}</kbd> : formatCombo(getBinding(id)).map((k) => <kbd key={k} className={kbd}>{k}</kbd>)}
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-[var(--color-text-tertiary)]">{tx('shortcuts.customHint')}</p>
        </section>
        {FIXED.map((g) => (
          <section key={g.key} className="mb-3 last:mb-0">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{tx(`shortcuts.groups.${g.key}`)}</h3>
            {g.note && <p className="mb-1 text-xs text-[var(--color-text-tertiary)]">{tx(`shortcuts.${g.note}`)}</p>}
            <ul className="divide-y divide-[var(--color-border)]">
              {g.items.map((i) => (
                <li key={i.label} className="flex items-center justify-between py-1.5 text-sm">
                  <span>{tx(`shortcuts.items.${i.label}`)}</span>
                  <span className="flex gap-1">{i.keys.map((k) => <kbd key={k} className={kbd}>{k}</kbd>)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
