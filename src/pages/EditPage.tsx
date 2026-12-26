import { useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  FileSpreadsheet,
  FileText,
  FileType2,
  Presentation,
  Upload,
} from 'lucide-react'
import { ACCEPTED_DOCUMENT_EXTENSIONS } from '@/tools/document/acceptedExtensions'
import { useWorkspace } from '@/workspace/WorkspaceContext'
import { cn } from '@/lib/utils'
import { ICON_TILE, Page, PageHeader } from '@/components/layout/PageShell'

// ── Tool definitions ───────────────────────────────────────────────────────────

interface EditTool {
  id: string
  nameKey: string
  descriptionKey: string
  extensionLabel: string
  newKey: string
  icon: React.ElementType
  route: string
  accept: string
  available: boolean
  features: string[]
}

const EDIT_TOOLS: EditTool[] = [
  {
    id: 'pdf',
    nameKey: 'tools.pdfEditor.name',
    descriptionKey: 'tools.pdfEditor.description',
    extensionLabel: 'PDF',
    icon: FileText,
    route: '/pdf/edit',
    newKey: 'tools.pdfEditor.newBlank',
    accept: 'application/pdf,.pdf,.edavio',
    available: true,
    features: ['home.pdf.feat1', 'home.pdf.feat2', 'home.pdf.feat3'],
  },
  {
    id: 'docs',
    nameKey: 'tools.documentEditor.name',
    descriptionKey: 'tools.documentEditor.description',
    extensionLabel: 'DOCX · TXT · MD · HTML',
    icon: FileType2,
    route: '/documents/edit',
    newKey: 'tools.documentEditor.newBlank',
    accept: `${ACCEPTED_DOCUMENT_EXTENSIONS},.edavio`,
    available: true,
    features: ['home.docs.feat1', 'home.docs.feat2', 'home.docs.feat3'],
  },
  {
    id: 'excel',
    nameKey: 'tools.spreadsheetEditor.name',
    descriptionKey: 'tools.spreadsheetEditor.description',
    extensionLabel: 'XLSX · XLS · CSV · ODS',
    icon: FileSpreadsheet,
    route: '/spreadsheets/edit',
    newKey: 'xl.newBlank',
    accept: '.xlsx,.xlsm,.xls,.csv,.tsv,.ods,.edavio',
    available: true,
    features: ['home.excel.feat1', 'home.excel.feat2', 'home.excel.feat3'],
  },
  {
    id: 'ppt',
    nameKey: 'tools.presentationEditor.name',
    descriptionKey: 'tools.presentationEditor.description',
    extensionLabel: 'PPTX',
    icon: Presentation,
    route: '/presentations/edit',
    newKey: 'slides.newBlank',
    accept: '.pptx,.edavio',
    available: true,
    features: ['home.ppt.feat1', 'home.ppt.feat2', 'home.ppt.feat3'],
  },
]

// ── Tool card ──────────────────────────────────────────────────────────────────

function EditToolCard({ tool }: { tool: EditTool }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { openFile } = useWorkspace()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileChosen = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = [...(e.target.files ?? [])]
      e.target.value = ''
      void (async () => { for (const f of files) await openFile(f) })()
    },
    [openFile],
  )

  const handleOpen = useCallback(() => {
    if (!tool.available) return
    fileInputRef.current?.click()
  }, [tool.available])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.target !== e.currentTarget) return // the inner button handles its own keys
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        handleOpen()
      }
    },
    [handleOpen],
  )

  const Icon = tool.icon

  return (
    <article
      role={tool.available ? 'button' : undefined}
      tabIndex={tool.available ? 0 : undefined}
      onClick={handleOpen}
      onKeyDown={handleKeyDown}
      className={cn(
        'group relative flex flex-col rounded-xl border p-5 transition-colors select-none',
        tool.available ? 'cursor-pointer border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-text-tertiary)]' : 'cursor-default border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] opacity-65',
      )}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className={ICON_TILE}><Icon className="size-5" aria-hidden /></div>
        <span className="font-mono text-[11px] text-[var(--color-text-tertiary)]">{tool.extensionLabel}</span>
      </div>
      <h2 className="text-base font-semibold text-[var(--color-text-primary)]">{t(tool.nameKey)}</h2>
      <p className="mt-1 flex-1 text-sm leading-relaxed text-[var(--color-text-secondary)]">{t(tool.descriptionKey)}</p>
      <p className="mt-3 text-xs text-[var(--color-text-tertiary)]">{tool.features.map((fk) => t(fk)).join(' · ')}</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {tool.available ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-accent)]">
              <Upload className="size-4" aria-hidden />
              {t('home.openFile')}
              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); navigate(tool.route, { state: { newBlank: true } }) }}
                className="text-sm text-[var(--color-text-secondary)] underline-offset-4 hover:text-[var(--color-text-primary)] hover:underline"
              >
                {t(tool.newKey)}
              </button>
          </>
        ) : (
          <span className="text-sm text-[var(--color-text-tertiary)]">{t('home.comingSoon')}</span>
        )}
      </div>
      <input ref={fileInputRef} type="file" multiple accept={tool.accept} className="sr-only" tabIndex={-1} onChange={handleFileChosen} />
    </article>
  )
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function EditPage() {
  const { t } = useTranslation()
  return (
    <Page>
      <PageHeader title={t('sections.edit')} subtitle={t('home.sections.editHint')} />
      <div className="grid gap-4 sm:grid-cols-2">
        {EDIT_TOOLS.map((tool) => (
          <EditToolCard key={tool.id} tool={tool} />
        ))}
      </div>
    </Page>
  )
}
