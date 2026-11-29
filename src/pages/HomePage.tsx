import { ToolRegistry } from '@/tools'
import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  FilePlus2,
  FileOutput,
  FolderOpen,
  FileSpreadsheet,
  FileText,
  FileType2,
  Images,
  Minimize2,
  Presentation,
} from 'lucide-react'
import { clearRecent, listRecent, openRecent, type RecentItem } from '@/workspace/recent'
import { cn } from '@/lib/utils'
import { ICON_TILE } from '@/components/layout/PageShell'

// ── Static section definitions ─────────────────────────────────────────────────

interface SectionTool {
  nameKey: string
  descriptionKey: string
  icon: React.ElementType
  iconBg: string
  route: string
  available: boolean
}

interface HomeSection {
  id: string
  titleKey: string
  subtitleKey: string
  accentColor: string
  headerBg: string
  headerText: string
  route: string
  tools: SectionTool[]
}

const SECTIONS: HomeSection[] = [
  {
    id: 'create',
    titleKey: 'sections.create',
    subtitleKey: 'home.sections.createHint',
    accentColor: 'from-fuchsia-500 to-pink-600',
    headerBg: 'bg-fuchsia-50 dark:bg-fuchsia-950/60',
    headerText: 'text-fuchsia-600 dark:text-fuchsia-400',
    route: '/create',
    tools: [
      { nameKey: 'createPage.pdf.title', descriptionKey: 'createPage.pdf.f2', icon: FileText, iconBg: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/60 dark:text-indigo-400', route: '/create', available: true },
      { nameKey: 'createPage.docs.title', descriptionKey: 'createPage.docs.f1', icon: FileType2, iconBg: 'bg-sky-100 text-sky-600 dark:bg-sky-900/60 dark:text-sky-400', route: '/create', available: true },
      { nameKey: 'createPage.excel.title', descriptionKey: 'createPage.excel.f1', icon: FileSpreadsheet, iconBg: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-400', route: '/create', available: true },
      { nameKey: 'createPage.ppt.title', descriptionKey: 'createPage.ppt.f1', icon: Presentation, iconBg: 'bg-orange-100 text-orange-600 dark:bg-orange-900/60 dark:text-orange-400', route: '/create', available: true },
    ],
  },
  {
    id: 'edit',
    titleKey: 'sections.edit',
    subtitleKey: 'home.sections.editHint',
    accentColor: 'from-indigo-500 to-violet-600',
    headerBg: 'bg-indigo-50 dark:bg-indigo-950/60',
    headerText: 'text-indigo-600 dark:text-indigo-400',
    route: '/edit',
    tools: [
      {
        nameKey: 'tools.pdfEditor.name',
        descriptionKey: 'tools.pdfEditor.description',
        icon: FileText,
        iconBg: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/60 dark:text-indigo-400',
        route: '/edit',
        available: true,
      },
      {
        nameKey: 'tools.documentEditor.name',
        descriptionKey: 'tools.documentEditor.description',
        icon: FileType2,
        iconBg: 'bg-sky-100 text-sky-600 dark:bg-sky-900/60 dark:text-sky-400',
        route: '/edit',
        available: true,
      },
      {
        nameKey: 'tools.spreadsheetEditor.name',
        descriptionKey: 'tools.spreadsheetEditor.description',
        icon: FileSpreadsheet,
        iconBg: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-400',
        route: '/edit',
        available: true,
      },
      {
        nameKey: 'tools.presentationEditor.name',
        descriptionKey: 'tools.presentationEditor.description',
        icon: Presentation,
        iconBg: 'bg-orange-100 text-orange-600 dark:bg-orange-900/60 dark:text-orange-400',
        route: '/presentations/edit',
        available: true,
      },
    ],
  },
  {
    id: 'read',
    titleKey: 'sections.read',
    subtitleKey: 'home.sections.readHint',
    accentColor: 'from-sky-500 to-blue-600',
    headerBg: 'bg-sky-50 dark:bg-sky-950/60',
    headerText: 'text-sky-600 dark:text-sky-400',
    route: '/read',
    tools: [
      {
        nameKey: 'tools.documentReader.name',
        descriptionKey: 'tools.documentReader.description',
        icon: BookOpen,
        iconBg: 'bg-sky-100 text-sky-600 dark:bg-sky-900/60 dark:text-sky-400',
        route: '/read',
        available: false,
      },
    ],
  },
  {
    id: 'compress',
    titleKey: 'sections.compress',
    subtitleKey: 'home.sections.compressHint',
    accentColor: 'from-emerald-500 to-teal-600',
    headerBg: 'bg-emerald-50 dark:bg-emerald-950/60',
    headerText: 'text-emerald-600 dark:text-emerald-400',
    route: '/compress',
    tools: [
      {
        nameKey: 'tools.pdfCompressor.name',
        descriptionKey: 'tools.pdfCompressor.description',
        icon: Minimize2,
        iconBg: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-400',
        route: '/compress',
        available: false,
      },
    ],
  },
  {
    id: 'convert',
    titleKey: 'sections.convert',
    subtitleKey: 'home.sections.convertHint',
    accentColor: 'from-orange-500 to-red-500',
    headerBg: 'bg-orange-50 dark:bg-orange-950/60',
    headerText: 'text-orange-600 dark:text-orange-400',
    route: '/convert/documents',
    tools: [
      {
        nameKey: 'tools.imageConverter.name',
        descriptionKey: 'tools.imageConverter.description',
        icon: Images,
        iconBg: 'bg-orange-100 text-orange-600 dark:bg-orange-900/60 dark:text-orange-400',
        route: '/convert/images',
        available: false,
      },
      {
        nameKey: 'tools.documentConverter.name',
        descriptionKey: 'tools.documentConverter.description',
        icon: FileOutput,
        iconBg: 'bg-red-100 text-red-600 dark:bg-red-900/60 dark:text-red-400',
        route: '/convert/documents',
        available: false,
      },
    ],
  },
  {
    id: 'pdf',
    titleKey: 'sections.pdf',
    subtitleKey: 'home.sections.pdfHint',
    accentColor: '',
    headerBg: '',
    headerText: '',
    route: '/pdf-tools/organize',
    tools: [],
  },
  {
    id: 'download',
    titleKey: 'sections.download',
    subtitleKey: 'home.sections.downloadHint',
    accentColor: 'from-rose-500 to-pink-600',
    headerBg: 'bg-rose-50 dark:bg-rose-950/60',
    headerText: 'text-rose-600 dark:text-rose-400',
    route: '/download',
    tools: [],
  },
]

const SECTION_ICON_BG: Record<string, string> = {
  read: 'bg-sky-100 text-sky-600 dark:bg-sky-900/60 dark:text-sky-400',
  compress: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-400',
  convert: 'bg-orange-100 text-orange-600 dark:bg-orange-900/60 dark:text-orange-400',
  pdf: '',
  download: 'bg-rose-100 text-rose-600 dark:bg-rose-900/60 dark:text-rose-400',
}
for (const sec of SECTIONS) {
  if (!SECTION_ICON_BG[sec.id]) continue
  sec.tools = ToolRegistry.list()
    .filter((tool) => tool.section === sec.id && tool.component)
    .map((tool) => ({ nameKey: tool.nameKey, descriptionKey: tool.descriptionKey, icon: tool.icon, iconBg: SECTION_ICON_BG[sec.id]!, route: tool.route, available: tool.status === 'available' }))
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function SectionCard({ section }: { section: HomeSection }) {
  const { t } = useTranslation()
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3 border-b border-[var(--color-border)] pb-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">{t(section.titleKey)}</h2>
          <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">{t(section.subtitleKey)}</p>
        </div>
        <Link to={section.route} className="inline-flex shrink-0 items-center gap-1 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
          {t('home.seeAll')}
          <ArrowRight className="size-3" aria-hidden />
        </Link>
      </div>
      <ul>
        {section.tools.map((tool) => {
          const Icon = tool.icon
          const row = (
            <div className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors', tool.available ? 'hover:bg-[var(--color-surface-raised)]' : 'opacity-55')}>
              <div className={cn(ICON_TILE, 'size-9')}><Icon className="size-4" aria-hidden /></div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">{t(tool.nameKey)}</p>
                <p className="truncate text-xs text-[var(--color-text-secondary)]">{t(tool.descriptionKey)}</p>
              </div>
              {!tool.available && <span className="shrink-0 text-[11px] text-[var(--color-text-tertiary)]">{t('home.comingSoon')}</span>}
            </div>
          )
          return <li key={tool.nameKey}>{tool.available ? <Link to={tool.route} className="block">{row}</Link> : row}</li>
        })}
      </ul>
    </section>
  )
}

const QUICK = [
  { key: 'pdf', icon: FileText, route: '/pdf/edit' },
  { key: 'docs', icon: FileType2, route: '/documents/edit' },
  { key: 'excel', icon: FileSpreadsheet, route: '/spreadsheets/edit' },
  { key: 'ppt', icon: Presentation, route: '/presentations/edit' },
] as const

// ── Page ───────────────────────────────────────────────────────────────────────

export default function HomePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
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
    navigate(r.route, file ? { state: { file } } : undefined)
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-24 sm:px-6">
      <section className="pt-14 pb-10">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-[var(--color-text-primary)]">{t('home.title')}</h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--color-text-secondary)]">{t('home.subtitle')}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link to="/create" className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]">
            <FilePlus2 className="size-4" aria-hidden />
            {t('home.newDocument')}
          </Link>
          <Link to="/edit" className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-surface-raised)]">
            <FolderOpen className="size-4" aria-hidden />
            {t('home.openFile')}
          </Link>
        </div>
        <p className="mt-5 text-xs text-[var(--color-text-tertiary)]">
          {t('home.heroFeature1')} · {t('home.heroFeature2')} · {t('home.heroFeature3')}
        </p>
      </section>

      <section className="pb-12">
        <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-[var(--color-text-tertiary)]">{t('home.quickStart')}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {QUICK.map((q) => {
            const Icon = q.icon
            return (
              <button key={q.key} type="button" onClick={() => navigate(q.route, { state: { newBlank: true } })}
                className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 text-left transition-colors hover:border-[var(--color-text-tertiary)]">
                <span className={ICON_TILE}><Icon className="size-5" aria-hidden /></span>
                <span>
                  <span className="block text-sm font-medium text-[var(--color-text-primary)]">{t(`home.quick.${q.key}`)}</span>
                  <span className="block text-xs text-[var(--color-text-tertiary)]">{t('home.quickBlank')}</span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      {recent.length > 0 && (
        <section className="pb-12">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--color-text-tertiary)]">{t('home.recent')}</h2>
            {recent.length > 1 && <input type="search" value={rq} onChange={(e) => setRq(e.target.value)} placeholder={t('home.recentSearch')} aria-label={t('home.recentSearch')} className="mx-3 h-7 min-w-0 flex-1 rounded-md border border-[var(--color-border)] bg-transparent px-2 text-xs outline-none focus:border-[var(--color-accent)]" />}
            <button type="button" onClick={() => void clearRecent()} className="text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]">{t('home.recentClear')}</button>
          </div>
          <ul className="divide-y divide-[var(--color-border)] rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)]">
            {shownRecent.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => void reopen(r)} className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm hover:bg-[var(--color-surface-raised)]">
                  <span className="truncate font-medium text-[var(--color-text-primary)]">{r.name}</span>
                  <span className="shrink-0 text-xs text-[var(--color-text-tertiary)]">{new Date(r.ts).toLocaleDateString()} · {(r.size / 1024 / 1024 >= 1 ? `${(r.size / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(r.size / 1024))} Ko`)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        {SECTIONS.filter((s) => s.tools.length > 0).map((section) => (
          <SectionCard key={section.id} section={section} />
        ))}
      </div>

      <p className="mt-14 text-xs text-[var(--color-text-tertiary)]">{t('home.privacyNote')}</p>
    </div>
  )
}
