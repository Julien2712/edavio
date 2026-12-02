import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Upload } from 'lucide-react'
import { isProjectFile } from '@/workspace/project'
import { useWorkspace } from '@/workspace/WorkspaceContext'
import { isEditorRoute } from '@/workspace/WorkspaceHost'

export const ROUTES: [RegExp, string][] = [
  [/\.pdf$/i, '/pdf/edit'],
  [/\.(docx|html?|md|markdown|txt)$/i, '/documents/edit'],
  [/\.(xlsx|xlsm|xls|csv|tsv|ods)$/i, '/spreadsheets/edit'],
  [/\.pptx$/i, '/presentations/edit'],
]

/** Dropping a file anywhere on a page (not inside an editor) opens it in the matching editor. */
export function DropOpen() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const ws = useWorkspace()
  const { pathname } = useLocation()
  const [over, setOver] = useState(false)
  const enabled = !isEditorRoute(pathname) && !/^\/(convert|compress|read|pdf-tools|download)/.test(pathname)

  useEffect(() => {
    if (!enabled) return
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setOver(true) } }
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setOver(false) }
    const prevent = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault() }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault(); depth = 0; setOver(false)
      const file = e.dataTransfer?.files[0]
      if (!file) return
      if (isProjectFile(file)) {
        const item = e.dataTransfer?.items?.[0] as (DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }) | undefined
        void (async () => {
          let handle: FileSystemFileHandle | undefined
          try {
            const h = await item?.getAsFileSystemHandle?.()
            if (h?.kind === 'file') handle = h as FileSystemFileHandle
          } catch { /* browser without the file-system API */ }
          await ws.openProjectFile(file, handle ? { handle } : undefined)
        })()
        return
      }
      const route = ROUTES.find(([re]) => re.test(file.name))?.[1]
      if (route) navigate(route, { state: { file } })
    }
    window.addEventListener('dragenter', enter); window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', prevent); window.addEventListener('drop', drop)
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave); window.removeEventListener('dragover', prevent); window.removeEventListener('drop', drop) }
  }, [enabled, navigate, ws])

  if (!over || !enabled) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center bg-[var(--color-accent)]/10 backdrop-blur-[2px]">
      <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--color-accent)] bg-[var(--color-surface)] px-12 py-10 shadow-xl">
        <Upload className="size-8 text-[var(--color-accent)]" aria-hidden />
        <p className="text-base font-medium text-[var(--color-text-primary)]">{t('dropOpen.title')}</p>
        <p className="text-xs text-[var(--color-text-tertiary)]">PDF · DOCX · XLSX · PPTX · CSV · MD · TXT</p>
      </div>
    </div>
  )
}
