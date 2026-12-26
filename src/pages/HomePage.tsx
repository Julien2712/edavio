import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, FileSpreadsheet, FileText, FileType2, Lock, Presentation, Search, Trash2, Upload, X } from 'lucide-react'
import { ToolRegistry } from '@/tools'
import { cn } from '@/lib/utils'
import { fmtSize } from '@/tools/shared/util'
import { formatCombo, getBinding, useBindingVersion } from '@/workspace/shortcuts'
import { isEditorRoute } from '@/workspace/WorkspaceHost'
import { useWorkspace } from '@/workspace/WorkspaceContext'
import { clearRecent, listRecent, openRecent, type RecentItem } from '@/workspace/recent'

// ── Colours per section (tile background + text, light and dark) ───────────────
const TONE: Record<string, string> = {
  edit: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
  read: 'bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
  compress: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  convert: 'bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300',
  pdf: 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300',
  download: 'bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
}
const SECTION_ORDER = ['edit', 'pdf', 'convert', 'compress', 'read', 'download']

const CREATE = [
  { key: 'pdf', icon: FileText, route: '/pdf/edit', tone: 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300' },
  { key: 'docs', icon: FileType2, route: '/documents/edit', tone: 'bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300' },
  { key: 'excel', icon: FileSpreadsheet, route: '/spreadsheets/edit', tone: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' },
  { key: 'ppt', icon: Presentation, route: '/presentations/edit', tone: 'bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300' },
] as const

const PICK = '.pdf,.docx,.html,.htm,.md,.markdown,.txt,.rtf,.xlsx,.xlsm,.xls,.csv,.tsv,.ods,.pptx,.edavio'

const extOf = (n: string) => (n.split('.').pop() ?? '').slice(0, 4).toUpperCase()
const EXT_TONE = (n: string) =>
  /\.pdf$/i.test(n) ? TONE.pdf! : /\.(docx|html?|md|markdown|txt)$/i.test(n) ? TONE.read! : /\.(xlsx|xlsm|xls|csv|tsv|ods)$/i.test(n) ? TONE.compress! : TONE.convert!

export default function HomePage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage ?? 'en'
  const tx = t as unknown as (k: string, o?: object) => string
  const navigate = useNavigate()
  const ws = useWorkspace()
  useBindingVersion()
  const pick = useRef<HTMLInputElement>(null)

  // ── recent files
  const [recent, setRecent] = useState<RecentItem[]>(() => listRecent())
  useEffect(() => {
    const f = () => setRecent(listRecent())
    window.addEventListener('edavio:recent', f)
    return () => window.removeEventListener('edavio:recent', f)
  }, [])
  const [rq, setRq] = useState('')
  const shownRecent = recent.filter((r) => { const q = rq.trim().toLowerCase(); return !q || r.name.toLowerCase().includes(q) || !!r.text?.includes(q) })
  const reopen = async (r: RecentItem) => {
    const file = await openRecent(r)
    if (!file) { ws.notify(tx('home.recentGone', { name: r.name })); return }
    if (isEditorRoute(r.route)) void ws.openFile(file)
    else navigate(r.route, { state: { file } })
  }

  // ── open a file from the picker
  const openPicked = (file: File | undefined) => {
    if (file) void ws.openFile(file)
  }

  // ── tools grid with section filter
  const [filter, setFilter] = useState<string>('all')
  const [q, setQ] = useState('')
  const tools = useMemo(
    () => ToolRegistry.list().filter((tool) => tool.component && tool.status === 'available' && SECTION_ORDER.includes(tool.section))
      .sort((a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section)),
    [],
  )
  const shown = tools.filter((tool) => {
    if (filter !== 'all' && tool.section !== filter) return false
    const s = q.trim().toLowerCase()
    return !s || `${tx(tool.nameKey)} ${tx(tool.descriptionKey)}`.toLowerCase().includes(s)
  })

  const groups = SECTION_ORDER.map((sec) => [sec, shown.filter((x) => x.section === sec)] as const).filter(([, l]) => l.length > 0)

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
      {/* Hero: one line of text, then the two things people do first */}
      <section className="pt-10 pb-8">
        <div className="flex flex-col gap-5">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-[var(--color-text-primary)] sm:text-4xl">{tx('home.title')}</h1>
            <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-[var(--color-text-secondary)]"><Lock className="size-3.5" aria-hidden />{tx('home.privacyNote')}</p>
          </div>
          <button type="button" onClick={() => window.dispatchEvent(new Event('edavio:palette'))}
            className="flex h-12 w-full items-center gap-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 text-left text-sm text-[var(--color-text-tertiary)] shadow-sm transition-colors hover:border-[var(--color-text-tertiary)]">
            <Search className="size-4" aria-hidden /><span className="flex-1">{tx('home.search')}</span><kbd className="rounded border border-[var(--color-border)] px-1.5 text-[11px]">{formatCombo(getBinding('palette')).join(' ')}</kbd>
          </button>
        </div>

        <div className="mt-7 grid gap-3 lg:grid-cols-[1fr_1.6fr]">
          {/* Open */}
          <button type="button" onClick={() => pick.current?.click()}
            className="group flex min-h-36 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-center transition-colors hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-light)]">
            <span className="flex size-11 items-center justify-center rounded-full bg-[var(--color-accent-light)] text-[var(--color-accent)]"><Upload className="size-5" aria-hidden /></span>
            <span className="text-sm font-semibold text-[var(--color-text-primary)]">{tx('home.dropTitle')}</span>
            <span className="text-xs text-[var(--color-text-tertiary)]">{tx('home.dropHint')}</span>
          </button>
          <input ref={pick} type="file" accept={PICK} aria-label={tx('home.openFile')} className="hidden" onChange={(e) => { openPicked(e.target.files?.[0]); e.target.value = '' }} />

          {/* Create */}
          <div className="grid grid-cols-2 gap-3">
            {CREATE.map((c) => {
              const Icon = c.icon
              return (
                <button key={c.key} type="button" onClick={() => navigate(c.route, { state: { newBlank: true } })}
                  className="flex items-center gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--color-text-tertiary)] hover:shadow-md">
                  <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', c.tone)}><Icon className="size-5" aria-hidden /></span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[var(--color-text-primary)]">{tx(`home.quick.${c.key}`)}</span>
                    <span className="block text-xs text-[var(--color-text-tertiary)]">{tx('home.createBlank')}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* Recent */}
      {recent.length > 0 && (
        <section className="pb-10">
          <div className="mb-3 flex items-center gap-3">
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">{tx('home.recent')}</h2>
            {recent.length > 1 && (
              <input type="search" value={rq} onChange={(e) => setRq(e.target.value)} placeholder={tx('home.recentSearch')} aria-label={tx('home.recentSearch')}
                className="ml-auto h-8 w-52 max-w-[45%] rounded-lg border border-[var(--color-border)] bg-transparent px-2.5 text-xs outline-none focus:border-[var(--color-accent)]" />
            )}
            <button type="button" onClick={() => void clearRecent()} title={tx('home.recentClear')} aria-label={tx('home.recentClear')}
              className={cn('rounded-md p-1.5 text-[var(--color-text-tertiary)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-text-primary)]', recent.length <= 1 && 'ml-auto')}><Trash2 className="size-4" /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {shownRecent.map((r) => (
              <button key={r.id} type="button" onClick={() => void reopen(r)}
                className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-left transition-colors hover:border-[var(--color-text-tertiary)]">
                <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold', EXT_TONE(r.name))}>{extOf(r.name)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-[var(--color-text-primary)]">{r.name}</span>
                  <span className="block truncate text-xs text-[var(--color-text-tertiary)]">{new Date(r.ts).toLocaleDateString(lang)} · {fmtSize(r.size)}</span>
                </span>
              </button>
            ))}
            {shownRecent.length === 0 && <p className="text-sm text-[var(--color-text-tertiary)]">{tx('home.noResult')}</p>}
          </div>
        </section>
      )}

      {/* All tools: tabs by category, grouped with a heading when "All" is selected */}
      <section>
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-[var(--color-border)]">
          <div role="tablist" aria-label={tx('home.allTools')} className="-mb-px flex flex-1 gap-1 overflow-x-auto">
            {['all', ...SECTION_ORDER].map((s) => {
              const n = s === 'all' ? tools.length : tools.filter((x) => x.section === s).length
              if (!n) return null
              return (
                <button key={s} role="tab" aria-selected={filter === s} type="button" onClick={() => setFilter(s)}
                  className={cn('flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors', filter === s ? 'border-[var(--color-accent)] text-[var(--color-text-primary)]' : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]')}>
                  {s === 'all' ? tx('home.allTools') : tx(`sections.${s}`)}
                  <span className="rounded-full bg-[var(--color-surface-raised)] px-1.5 text-[11px] text-[var(--color-text-tertiary)]">{n}</span>
                </button>
              )
            })}
          </div>
          <div className="relative mb-2 w-full sm:mb-0 sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--color-text-tertiary)]" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('home.filterTools')} aria-label={tx('home.filterTools')}
              className="h-8 w-full rounded-lg border border-[var(--color-border)] bg-transparent pl-8 pr-7 text-xs outline-none focus:border-[var(--color-accent)]" />
            {q && <button type="button" aria-label={tx('shortcuts.close')} onClick={() => setQ('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)]"><X className="size-3.5" /></button>}
          </div>
        </div>

        <div className="space-y-9">
          {groups.map(([sec, list]) => (
            <div key={sec}>
              {filter === 'all' && !q.trim() && (
                <div className="mb-3 flex items-baseline gap-3">
                  <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">{tx(`sections.${sec}`)}</h3>
                  <p className="truncate text-xs text-[var(--color-text-tertiary)]">{tx(`home.sections.${sec}Hint`)}</p>
                  <Link to={list[0]!.route} className="ml-auto hidden shrink-0 items-center gap-1 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] sm:inline-flex">{tx('home.seeAll')}<ArrowRight className="size-3" aria-hidden /></Link>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((tool) => {
                  const Icon = tool.icon
                  return (
                    <Link key={tool.id} to={tool.route}
                      className="flex items-start gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 transition-all hover:-translate-y-0.5 hover:border-[var(--color-text-tertiary)] hover:shadow-sm">
                      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', TONE[tool.section])}><Icon className="size-[18px]" aria-hidden /></span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[var(--color-text-primary)]">{tx(tool.nameKey)}</span>
                        <span className="mt-0.5 line-clamp-2 text-xs leading-snug text-[var(--color-text-secondary)]">{tx(tool.descriptionKey)}</span>
                      </span>
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
          {groups.length === 0 && <p className="text-sm text-[var(--color-text-tertiary)]">{tx('home.noResult')}</p>}
        </div>
      </section>
    </div>
  )
}
