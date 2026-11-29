import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { FilePlus2, Search } from 'lucide-react'
import { matches } from '@/workspace/shortcuts'
import { ToolRegistry } from '@/core/tools/registry'
import { cn } from '@/lib/utils'

interface Item { id: string; label: string; hint: string; icon: React.ComponentType<{ className?: string }>; run: () => void }

const NEW_DOCS = [
  { key: 'pdf', route: '/pdf/edit' },
  { key: 'docs', route: '/documents/edit' },
  { key: 'excel', route: '/spreadsheets/edit' },
  { key: 'ppt', route: '/presentations/edit' },
] as const

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Ctrl/Cmd + K: jump to any tool or start a new document. */
export function CommandPalette() {
  const { t } = useTranslation()
  const tx = t as unknown as (k: string) => string
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (matches(e, 'palette')) { e.preventDefault(); setOpen((o) => !o); setQ(''); setIdx(0) }
      else if (e.key === 'Escape') setOpen(false)
    }
    const ev = () => { setOpen(true); setQ(''); setIdx(0) }
    window.addEventListener('keydown', k)
    window.addEventListener('edavio:palette', ev)
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('edavio:palette', ev) }
  }, [])
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 0) }, [open])

  const items = useMemo<Item[]>(() => {
    const go = (route: string, state?: unknown) => () => { setOpen(false); navigate(route, { state }) }
    const created: Item[] = NEW_DOCS.map((d) => ({ id: `new-${d.key}`, label: tx(`home.quick.${d.key}`), hint: tx('palette.new'), icon: FilePlus2, run: go(d.route, { newBlank: true }) }))
    const tools: Item[] = ToolRegistry.list().filter((x) => x.status === 'available').map((x) => ({ id: x.id, label: tx(x.nameKey), hint: tx(`sections.${x.section}`), icon: x.icon, run: go(x.route) }))
    return [...created, ...tools]
  }, [tx, navigate])

  const shown = useMemo(() => {
    const n = norm(q.trim())
    if (!n) return items
    const tokens = n.split(/\s+/)
    return items.filter((i) => { const hay = norm(`${i.label} ${i.hint}`); return tokens.every((tk) => hay.includes(tk)) })
  }, [items, q])

  if (!open) return null
  const active = Math.min(idx, Math.max(0, shown.length - 1))
  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/40 p-4 pt-[14vh]" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label={tx('palette.title')} className="w-full max-w-lg overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-[var(--color-border)] px-4">
          <Search className="size-4 text-[var(--color-text-tertiary)]" aria-hidden />
          <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setIdx(0) }} placeholder={tx('palette.placeholder')} aria-label={tx('palette.placeholder')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(shown.length - 1, i + 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)) }
              else if (e.key === 'Enter') shown[active]?.run()
            }}
            style={{ outline: "none", boxShadow: "none" }} className="h-12 flex-1 bg-transparent text-sm text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-tertiary)]" />
          <kbd className="rounded border border-[var(--color-border)] px-1.5 py-0.5 text-[10px] text-[var(--color-text-tertiary)]">Esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-1.5" role="listbox">
          {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-[var(--color-text-tertiary)]">{tx('palette.none')}</li>}
          {shown.map((it, i) => {
            const Icon = it.icon
            return (
              <li key={it.id} role="option" aria-selected={i === active}>
                <button type="button" onMouseMove={() => setIdx(i)} onClick={it.run}
                  className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm', i === active ? 'bg-[var(--color-accent-light)] text-[var(--color-accent)]' : 'text-[var(--color-text-primary)]')}>
                  <Icon className="size-4 shrink-0" />
                  <span className="flex-1 truncate">{it.label}</span>
                  <span className="text-xs text-[var(--color-text-tertiary)]">{it.hint}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
