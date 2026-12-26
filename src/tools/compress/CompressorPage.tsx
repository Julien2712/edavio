import { useRef, useState } from 'react'
import i18nCore from '@/core/i18n'
import { useTranslation } from 'react-i18next'
import { Download, FileArchive, Loader2, Trash2, Upload, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { PlannedTool } from '../planned/PlannedTool'
import { ToolError, fmtSize, zipFiles } from '../shared/util'
import { DOC_RE, IMG_RE, MEDIA_RE, OFFICE_RE, compressFile, compressPdfToTarget, estimatePdf, compressImage, compressMedia, compressZipDocument, type CompressResult, type ImageFormat, type Level } from './compressors'

interface Item {
  id: string
  file: File
  status: 'wait' | 'busy' | 'done' | 'error'
  progress: number
  result?: CompressResult
  error?: string
}

const fmt = fmtSize

function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

interface Cfg {
  toolId: string
  formats: string[]
  re: RegExp
  hint: string
  /** extra options */
  image?: boolean
  media?: boolean
  run: (file: File, level: Level, o: { strip: boolean; format: ImageFormat; quality: number | undefined; maxPx: number | undefined }, p: (r: number) => void) => Promise<CompressResult>
}

function BatchCompressor({ cfg }: { cfg: Cfg }) {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, unknown>) => (t as unknown as (k: string, o?: unknown) => string)(`compressor.${k}`, o)
  const [items, setItems] = useState<Item[]>([])
  const [level, setLevel] = useState<Level>('balanced')
  const [strip, setStrip] = useState(false)
  const [format, setFormat] = useState<ImageFormat>('auto')
  const [quality, setQuality] = useState<number | undefined>(undefined)
  const [maxPx, setMaxPx] = useState<number | undefined>(undefined)
  const [running, setRunning] = useState(false)
  const [targetMb, setTargetMb] = useState<number | undefined>(undefined)
  const [est, setEst] = useState<{ before: number; sizes: Record<Level, number> } | 'busy' | null>(null)
  const [hit, setHit] = useState<Record<string, boolean>>({})
  const input = useRef<HTMLInputElement>(null)

  const add = (files: FileList | File[]) => {
    const ok = [...files].filter((f) => cfg.re.test(f.name))
    setItems((cur) => [...cur, ...ok.map((file) => ({ id: crypto.randomUUID(), file, status: 'wait' as const, progress: 0 }))])
  }
  const patch = (id: string, p: Partial<Item>) => setItems((cur) => cur.map((i) => (i.id === id ? { ...i, ...p } : i)))

  // a setting changed: files already done go through again
  const redo = () => { if (!running) setItems((cur) => cur.map((i) => (i.status === 'done' || i.status === 'error' ? { id: i.id, file: i.file, status: 'wait', progress: 0 } : i))) }

  const run = async () => {
    setRunning(true)
    for (const it of items) {
      if (it.status === 'done') continue
      patch(it.id, { status: 'busy', progress: 0 })
      try {
        const isPdf = cfg.toolId === 'pdf-compressor' && /\.pdf$/i.test(it.file.name)
        let result: CompressResult
        if (isPdf && targetMb) {
          const r = await compressPdfToTarget(it.file, targetMb * 1048576, strip, (p) => patch(it.id, { progress: p }))
          setHit((h) => ({ ...h, [it.id]: r.reached }))
          result = r
        } else result = await cfg.run(it.file, level, { strip, format, quality, maxPx }, (p) => patch(it.id, { progress: p }))
        patch(it.id, { status: 'done', progress: 1, result })
      } catch (e) {
        console.error(e)
        patch(it.id, { status: 'error', error: e instanceof ToolError ? e.message : undefined })
      }
    }
    setRunning(false)
  }

  const done = items.filter((i) => i.status === 'done' && i.result)
  const totalBefore = done.reduce((a, i) => a + i.result!.before, 0)
  const totalAfter = done.reduce((a, i) => a + i.result!.after, 0)
  const downloadAll = async () => {
    if (done.length === 1) return save(done[0]!.result!.blob, done[0]!.result!.name)
    save(await zipFiles(done.map((i) => i.result!)), 'edavio-compressed.zip')
  }

  return (
    <PlannedTool toolId={cfg.toolId} formats={cfg.formats} features={[]} hideDrop live>
      <div
        role="button" tabIndex={0} onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files) }}
        className="mt-8 flex cursor-pointer flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-10 text-center transition-colors hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-light)]"
      >
        <div className="flex size-12 items-center justify-center rounded-xl bg-[var(--color-surface-sunken)] text-[var(--color-text-tertiary)]"><Upload className="size-5" aria-hidden /></div>
        <p className="text-sm font-medium text-[var(--color-text-primary)]">{c('drop')}</p>
        <p className="text-xs text-[var(--color-text-tertiary)]">{cfg.hint}</p>
      </div>
      <input ref={input} aria-label={i18nCore.t('a11y.selectFiles')} type="file" multiple accept={cfg.formats.map((f) => '.' + f.toLowerCase()).join(',')} className="sr-only" tabIndex={-1} onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = '' }} />

      <div onChange={redo} onClick={(e) => { if ((e.target as HTMLElement).closest('button[data-level]')) redo() }} className="mt-6 rounded-xl border border-[var(--color-border)] p-5">
        <h2 className="mb-3 text-xs font-medium uppercase tracking-widest text-[var(--color-text-tertiary)]">{c('level')}</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {(['light', 'balanced', 'max'] as Level[]).map((l) => (
            <button key={l} type="button" data-level onClick={() => setLevel(l)} className={cn('rounded-lg border p-3 text-left', level === l ? 'border-[var(--color-accent)] bg-[var(--color-accent-light)]' : 'border-[var(--color-border)] hover:border-[var(--color-accent)]')}>
              <p className="text-sm font-medium text-[var(--color-text-primary)]">{c(l)}</p>
              <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">{c(`${l}Hint`)}</p>
            </button>
          ))}
        </div>
        {cfg.toolId === 'pdf-compressor' && (
          <div className="mt-4 space-y-2 text-sm text-[var(--color-text-secondary)]">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2">{c('targetSize')}
                <input type="number" min={0.1} step={0.1} placeholder={c('auto')} value={targetMb ?? ''} onChange={(e) => setTargetMb(e.target.value ? Number(e.target.value) : undefined)} className="h-9 w-24 rounded-md border border-[var(--color-border)] bg-transparent px-2 outline-none" /> {i18nCore.resolvedLanguage === 'fr' ? 'Mo' : 'MB'}
              </label>
              <Button size="xs" variant="secondary" disabled={!items.some((i) => /\.pdf$/i.test(i.file.name)) || est === 'busy' || running} onClick={async () => {
                const f = items.find((i) => /\.pdf$/i.test(i.file.name))!.file
                setEst('busy'); try { setEst({ before: f.size, sizes: await estimatePdf(f, strip) }) } catch { setEst(null) }
              }}>{est === 'busy' ? <Loader2 className="size-3.5 animate-spin" /> : null}{c('estimate')}</Button>
            </div>
            {targetMb ? <p className="text-xs text-[var(--color-text-tertiary)]">{c('targetHint')}</p> : null}
            {est && est !== 'busy' && <p className="text-xs">{(['light', 'balanced', 'max'] as Level[]).map((l) => `${c(l)} : ${fmt(est.sizes[l])}`).join(' · ')} <span className="text-[var(--color-text-tertiary)]">({c('estimateOf')} {fmt(est.before)})</span></p>}
          </div>
        )}
        {cfg.toolId === 'pdf-compressor' && <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-[var(--color-text-secondary)]"><input type="checkbox" checked={strip} onChange={(e) => setStrip(e.target.checked)} />{c('stripMeta')}</label>}
        {cfg.image && (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-[var(--color-text-secondary)]">{c('outFormat')}
              <select value={format} onChange={(e) => setFormat(e.target.value as ImageFormat)} className="mt-1 h-9 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-sm">
                <option value="auto">{c('sameFormat')}</option><option value="jpeg">JPEG</option><option value="webp">WebP</option><option value="png">PNG</option>
              </select></label>
            <label className="text-xs text-[var(--color-text-secondary)]">{c('quality')} {quality ? `${Math.round(quality * 100)} %` : c('auto')}
              <input type="range" min={30} max={100} value={Math.round((quality ?? 0.74) * 100)} onChange={(e) => setQuality(Number(e.target.value) / 100)} className="mt-2 w-full" /></label>
            <label className="text-xs text-[var(--color-text-secondary)]">{c('maxSide')}
              <input type="number" min={100} max={12000} placeholder={c('auto')} value={maxPx ?? ''} onChange={(e) => setMaxPx(e.target.value ? Number(e.target.value) : undefined)} className="mt-1 h-9 w-full rounded-md border border-[var(--color-border)] bg-transparent px-2 text-sm outline-none" /></label>
          </div>
        )}
        {cfg.media && <p className="mt-4 text-xs text-[var(--color-text-tertiary)]">{c('mediaHint')}</p>}
      </div>

      {items.length > 0 && (
        <ul className="mt-6 divide-y divide-[var(--color-border-subtle)] overflow-hidden rounded-xl border border-[var(--color-border)]">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-3">
              <FileArchive className="size-5 shrink-0 text-[var(--color-text-tertiary)]" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">{i.file.name}</p>
                <p className="text-xs text-[var(--color-text-tertiary)]">
                  {i.status === 'done' && i.result ? (i.result.unchanged ? `${fmt(i.result.before)} · ${c('noGain')}` : `${fmt(i.result.before)} → ${fmt(i.result.after)} (${i.result.after > i.result.before ? '+' : '−'}${Math.abs(Math.round((1 - i.result.after / i.result.before) * 100))} %)${i.result.after > i.result.before ? ` · ${c('bigger')}` : ''}`) : i.status === 'error' ? i.error ?? c('error') : fmt(i.file.size)}{i.status === 'done' && hit[i.id] === false ? ` · ${c('targetMissed')}` : ''}
                </p>
                {i.status === 'busy' && <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-[var(--color-border)]"><div className="h-full bg-[var(--color-accent)] transition-all" style={{ width: `${Math.round(i.progress * 100)}%` }} /></div>}
              </div>
              {i.status === 'busy' && <Loader2 className="size-4 animate-spin text-[var(--color-accent)]" />}
              {i.status === 'done' && i.result && (<><CheckCircle2 className="size-4 text-emerald-600" /><Button size="xs" variant="secondary" onClick={() => save(i.result!.blob, i.result!.name)}><Download className="size-3.5" />{c('download')}</Button></>)}
              {!running && <button type="button" aria-label={c('remove')} onClick={() => setItems((cur) => cur.filter((x) => x.id !== i.id))} className="rounded p-1 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"><Trash2 className="size-4" /></button>}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button disabled={running || !items.some((i) => i.status !== 'done')} onClick={() => void run()} className="h-10 flex-1">{running ? c('running') : c('run')}</Button>
        {done.length > 0 && <Button variant="secondary" className="h-10" onClick={() => void downloadAll()}><Download className="size-4" />{done.length > 1 ? c('downloadZip') : c('download')}</Button>}
      </div>
      {done.length > 0 && <p className="mt-3 text-center text-sm text-[var(--color-text-secondary)]">{c('total', { before: fmt(totalBefore), after: fmt(totalAfter), pct: Math.max(0, Math.round((1 - totalAfter / Math.max(1, totalBefore)) * 100)) })}</p>}
    </PlannedTool>
  )
}

const DOC_FORMATS = ['PDF', 'DOCX', 'PPTX', 'XLSX', 'ODT', 'ODS', 'ODP', 'EPUB', 'ZIP']
const IMG_FORMATS = ['JPG', 'JPEG', 'PNG', 'WebP', 'GIF', 'BMP', 'AVIF', 'SVG']
const MEDIA_FORMATS = ['MP4', 'MOV', 'MKV', 'WebM', 'M4V', 'MP3', 'WAV', 'OGG', 'AAC', 'M4A', 'FLAC', 'OPUS']

const CONFIGS: Record<string, Cfg> = {
  'pdf-compressor': { toolId: 'pdf-compressor', formats: [...DOC_FORMATS.filter((f) => f !== 'ZIP'), 'JPG', 'PNG', 'WebP'], re: /\.(pdf|docx|pptx|xlsx|odt|ods|odp|epub|jpe?g|png|webp)$/i, hint: 'PDF, Word, PowerPoint, Excel, images', run: (f, l, o, p) => compressFile(f, l, o.strip, p) },
  'file-compressor': { toolId: 'file-compressor', formats: [...DOC_FORMATS, ...IMG_FORMATS, ...MEDIA_FORMATS], re: new RegExp(`${DOC_RE.source}|${IMG_RE.source}|${MEDIA_RE.source}`, 'i'), hint: 'PDF, Office, ZIP, images, audio, video', image: true, media: true, run: (f, l, o, p) => (IMG_RE.test(f.name) ? compressImage(f, l, { format: o.format, quality: o.quality, maxPx: o.maxPx }) : compressFile(f, l, o.strip, p)) },
  'office-compressor': { toolId: 'office-compressor', formats: ['DOCX', 'PPTX', 'XLSX', 'ODT', 'ODS', 'ODP', 'EPUB'], re: OFFICE_RE, hint: 'Word, Excel, PowerPoint, OpenDocument', run: (f, l, _o, p) => compressZipDocument(f, l, p) },
  'image-compressor': { toolId: 'image-compressor', formats: IMG_FORMATS, re: IMG_RE, hint: 'JPG, PNG, WebP, GIF, BMP, AVIF, SVG', image: true, run: (f, l, o) => compressImage(f, l, { format: o.format, quality: o.quality, maxPx: o.maxPx }) },
  'media-compressor': { toolId: 'media-compressor', formats: MEDIA_FORMATS, re: MEDIA_RE, hint: 'MP4, MOV, MKV, WebM, MP3, WAV, OGG…', media: true, run: (f, l, _o, p) => compressMedia(f, l, p) },
}

export function makeCompressorPage(id: string) {
  return function Page() {
    return <BatchCompressor cfg={CONFIGS[id]!} />
  }
}

export default makeCompressorPage('pdf-compressor')
