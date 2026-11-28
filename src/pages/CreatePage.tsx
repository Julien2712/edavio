import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FileType2,
  Presentation,
} from 'lucide-react'
import { ICON_TILE, Page, PageHeader } from '@/components/layout/PageShell'

interface CreateOption {
  id: string
  titleKey: string
  descriptionKey: string
  badge: string
  icon: React.ElementType
  route: string
  state?: Record<string, unknown>
  features: string[]
}

const CREATE_OPTIONS: CreateOption[] = [
  {
    id: 'pdf',
    titleKey: 'createPage.pdf.title',
    descriptionKey: 'createPage.pdf.description',
    badge: 'PDF',
    icon: FileText,
    route: '/pdf/edit',
    state: { newBlank: true },
    features: ['createPage.pdf.f1', 'createPage.pdf.f2', 'createPage.pdf.f3'],
  },
  {
    id: 'docs',
    titleKey: 'createPage.docs.title',
    descriptionKey: 'createPage.docs.description',
    badge: 'DOCX · MD · TXT',
    icon: FileType2,
    route: '/documents/edit',
    state: { newBlank: true },
    features: ['createPage.docs.f1', 'createPage.docs.f2', 'createPage.docs.f3'],
  },
  {
    id: 'excel',
    titleKey: 'createPage.excel.title',
    descriptionKey: 'createPage.excel.description',
    badge: 'XLSX · CSV',
    icon: FileSpreadsheet,
    route: '/spreadsheets/edit',
    state: { newBlank: true },
    features: ['createPage.excel.f1', 'createPage.excel.f2', 'createPage.excel.f3'],
  },
  {
    id: 'ppt',
    titleKey: 'createPage.ppt.title',
    descriptionKey: 'createPage.ppt.description',
    badge: 'PPTX',
    icon: Presentation,
    route: '/presentations/edit',
    state: { newBlank: true },
    features: ['createPage.ppt.f1', 'createPage.ppt.f2', 'createPage.ppt.f3'],
  },
]

export default function CreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <Page>
      <PageHeader title={t('sections.create')} subtitle={t('home.sections.createHint')} />
      <section className="grid gap-4 sm:grid-cols-2">
        {CREATE_OPTIONS.map((opt) => {
          const Icon = opt.icon
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => navigate(opt.route, { state: opt.state })}
              className="group flex flex-col rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 text-left transition-colors hover:border-[var(--color-text-tertiary)]"
            >
              <div className="mb-4 flex w-full items-start justify-between gap-3">
                <div className={ICON_TILE}><Icon className="size-5" aria-hidden /></div>
                <span className="font-mono text-[11px] text-[var(--color-text-tertiary)]">{opt.badge}</span>
              </div>
              <h2 className="text-base font-semibold text-[var(--color-text-primary)]">{t(opt.titleKey)}</h2>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-[var(--color-text-secondary)]">{t(opt.descriptionKey)}</p>
              <p className="mt-3 text-xs text-[var(--color-text-tertiary)]">{opt.features.map((fk) => t(fk)).join(' · ')}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-accent)]">
                <FilePlus2 className="size-4" aria-hidden />
                {t('createPage.cta')}
                <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
            </button>
          )
        })}
      </section>
    </Page>
  )
}
