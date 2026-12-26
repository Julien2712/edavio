import { useRef, type ReactNode } from 'react'
import i18nCore from '@/core/i18n'
import { FileText, Upload, X } from 'lucide-react'
import { fmtSize } from '../shared/util'
import { cn } from '@/lib/utils'

export function DropZone({ accept, re, multiple, onFiles, label, hint, compact }: { accept: string; re: RegExp; multiple?: boolean; onFiles: (f: File[]) => void; label: string; hint?: string; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const take = (list: FileList | File[]) => { const f = [...list].filter((x) => re.test(x.name)); if (f.length) onFiles(multiple ? f : f.slice(0, 1)) }
  return (
    <>
      <div role="button" tabIndex={0} onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); take(e.dataTransfer.files) }}
        className={cn('flex cursor-pointer flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-6 text-center transition-colors hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-light)]', compact ? 'py-6' : 'py-12')}>
        <div className="flex size-11 items-center justify-center rounded-xl bg-[var(--color-surface-sunken)] text-[var(--color-text-tertiary)]"><Upload className="size-5" aria-hidden /></div>
        <p className="text-sm font-medium text-[var(--color-text-primary)]">{label}</p>
        {hint && <p className="text-xs text-[var(--color-text-tertiary)]">{hint}</p>}
      </div>
      <input ref={input} aria-label={i18nCore.t('a11y.selectFiles')} type="file" multiple={multiple} accept={accept} className="sr-only" tabIndex={-1} onChange={(e) => { if (e.target.files) take(e.target.files); e.target.value = '' }} />
    </>
  )
}

export function Panel({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--color-border)] p-5">
      {title && <h3 className="mb-3 text-xs font-medium uppercase tracking-widest text-[var(--color-text-tertiary)]">{title}</h3>}
      {children}
    </div>
  )
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className={cn('rounded-lg border px-3 py-1.5 text-sm', active ? 'border-[var(--color-accent)] bg-[var(--color-accent-light)] font-medium text-[var(--color-accent)]' : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent)]')}>{children}</button>
}


/** List of queued files (batch mode) with per-file removal. */
export function FileList({ files, onRemove, disabled }: { files: File[]; onRemove: (i: number) => void; disabled?: boolean }) {
  return (
    <ul className="divide-y divide-[var(--color-border)] rounded-xl border border-[var(--color-border)] text-sm">
      {files.map((f, i) => (
        <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-4 py-2.5">
          <FileText className="size-4 text-[var(--color-text-tertiary)]" aria-hidden /><span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
          <span className="text-xs text-[var(--color-text-tertiary)]">{fmtSize(f.size)}</span>
          {!disabled && <button type="button" aria-label={i18nCore.t('a11y.remove')} className="text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]" onClick={() => onRemove(i)}><X className="size-4" /></button>}
        </li>
      ))}
    </ul>
  )
}
