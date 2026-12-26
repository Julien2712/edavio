import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Upload } from 'lucide-react'
import { isProjectFile } from '@/workspace/project'
import { useWorkspace } from '@/workspace/WorkspaceContext'

/** Dropping files anywhere on a page or on an open document opens them in the matching editor. */
export function DropOpen() {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const { pathname } = useLocation()
  const [over, setOver] = useState(false)
  const enabled = !/^\/(convert|compress|read|pdf-tools|download)/.test(pathname)

  useEffect(() => {
    if (!enabled) return
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setOver(true) } }
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setOver(false) }
    const prevent = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault() }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = 0; setOver(false)
      if (e.defaultPrevented) return // an editor's own drop zone took it
      e.preventDefault()
      // files and handles must be read before the first await: the browser empties the drop event afterwards
      const dropped = [...(e.dataTransfer?.items ?? [])].filter((it) => it.kind === 'file').map((it) => {
        const item = it as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }
        const file = item.getAsFile()
        return { file, handle: file && isProjectFile(file) ? item.getAsFileSystemHandle?.().catch(() => null) : undefined }
      })
      void (async () => {
        for (const { file, handle } of dropped) {
          if (!file) continue
          const h = await handle
          await ws.openFile(file, h?.kind === 'file' ? { handle: h as FileSystemFileHandle } : undefined)
        }
      })()
    }
    window.addEventListener('dragenter', enter); window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', prevent); window.addEventListener('drop', drop)
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave); window.removeEventListener('dragover', prevent); window.removeEventListener('drop', drop) }
  }, [enabled, ws])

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
