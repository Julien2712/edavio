import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PDFDocument, degrees } from 'pdf-lib'
import { Copy, Download, FilePlus2, Loader2, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, fmtSize, loadPdfJs, saveBlob, zipFiles } from '../shared/util'
import { cn } from '@/lib/utils'
import { Chip, DropZone, Panel } from './ui'

interface Source { id: string; name: string; bytes: Uint8Array; doc: PDFDocumentProxy; n: number }
interface Pg { id: string; src: string; index: number; rot: number }
type Mode = 'merge' | 'every' | 'ranges' | 'selected'

/** "1-3, 5, 7-9" → [[1,2,3],[5],[7,8,9]] (1-based, clipped to the page count) */
export function parseRanges(text: string, max: number): number[][] {
  const out: number[][] = []
  for (const part of text.split(',')) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!m) continue
    const a = Math.max(1, +m[1]!), b = Math.min(max, +(m[2] ?? m[1]!))
    if (a <= b) out.push(Array.from({ length: b - a + 1 }, (_, i) => a + i))
  }
  return out
}

export default function PdfOrganizerPage() {
  const { t } = useTranslation()
  const c = (k: string) => (t as unknown as (k: string) => string)(`pdftools.org.${k}`)
  const [sources, setSources] = useState<Source[]>([])
  const [pages, setPages] = useState<Pg[]>([])
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [mode, setMode] = useState<Mode>('merge')
  const [every, setEvery] = useState(1)
  const [ranges, setRanges] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dragId = useRef<string | null>(null)
  const rendering = useRef(new Set<string>())

  const add = async (files: File[]) => {
    setError('')
    try {
      const pdfjs = await loadPdfJs()
      for (const f of files) {
        const bytes = new Uint8Array(await f.arrayBuffer())
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise
        const id = crypto.randomUUID()
        setSources((s) => [...s, { id, name: f.name, bytes, doc, n: doc.numPages }])
        setPages((p) => [...p, ...Array.from({ length: doc.numPages }, (_, index) => ({ id: crypto.randomUUID(), src: id, index, rot: 0 }))])
      }
    } catch (e) { console.error(e); setError(c('openError')) }
  }

  // thumbnails, one at a time
  useEffect(() => {
    let live = true
    void (async () => {
      for (const p of pages) {
        const key = `${p.src}:${p.index}`
        if (!live) return
        if (thumbs[key] || rendering.current.has(key)) continue
        rendering.current.add(key)
        const src = sources.find((s) => s.id === p.src)
        if (!src) continue
        const page = await src.doc.getPage(p.index + 1)
        const vp = page.getViewport({ scale: 190 / page.getViewport({ scale: 1 }).width })
        const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height)
        const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height)
        await page.render({ canvasContext: g, viewport: vp, canvas: cv }).promise
        setThumbs((x) => ({ ...x, [key]: cv.toDataURL('image/jpeg', 0.7) }))
      }
    })()
    return () => { live = false }
  }, [pages, sources, thumbs])

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const target = useCallback(() => (sel.size ? pages.filter((p) => sel.has(p.id)).map((p) => p.id) : pages.map((p) => p.id)), [sel, pages])
  const rotate = (d: number) => { const ids = new Set(target()); setPages((p) => p.map((x) => (ids.has(x.id) ? { ...x, rot: (x.rot + d + 360) % 360 } : x))) }
  const remove = () => { setPages((p) => p.filter((x) => !sel.has(x.id))); setSel(new Set()) }
  const duplicate = () => setPages((p) => p.flatMap((x) => (sel.has(x.id) ? [x, { ...x, id: crypto.randomUUID() }] : [x])))
  const move = (id: string, before: string) => setPages((p) => { const from = p.find((x) => x.id === id); if (!from || id === before) return p; const rest = p.filter((x) => x.id !== id); const at = rest.findIndex((x) => x.id === before); rest.splice(at, 0, from); return rest })

  const build = async (list: Pg[]): Promise<Blob> => {
    const out = await PDFDocument.create()
    const loaded = new Map<string, PDFDocument>()
    for (const p of list) {
      let d = loaded.get(p.src)
      if (!d) { d = await PDFDocument.load(sources.find((s) => s.id === p.src)!.bytes, { ignoreEncryption: true }); loaded.set(p.src, d) }
      const [cp] = await out.copyPages(d, [p.index])
      if (p.rot) cp!.setRotation(degrees((cp!.getRotation().angle + p.rot) % 360))
      out.addPage(cp!)
    }
    return new Blob([(await out.save()) as BlobPart], { type: 'application/pdf' })
  }

  const exportAll = async () => {
    setBusy(true); setError('')
    try {
      const base = sources.length === 1 ? baseName(sources[0]!.name) : 'edavio'
      if (mode === 'merge') return saveBlob(await build(pages), `${base}${sources.length > 1 ? '-merged' : '-edited'}.pdf`)
      if (mode === 'selected') { if (!sel.size) return setError(c('needSelection')); return saveBlob(await build(pages.filter((p) => sel.has(p.id))), `${base}-extract.pdf`) }
      const groups = mode === 'every'
        ? Array.from({ length: Math.ceil(pages.length / Math.max(1, every)) }, (_, i) => pages.slice(i * every, (i + 1) * every))
        : parseRanges(ranges, pages.length).map((r) => r.map((n) => pages[n - 1]!))
      if (!groups.length) return setError(c('needRanges'))
      const files = await Promise.all(groups.map(async (g, i) => ({ name: `${base}-${String(i + 1).padStart(2, '0')}.pdf`, blob: await build(g) })))
      saveBlob(files.length === 1 ? files[0]!.blob : await zipFiles(files), files.length === 1 ? files[0]!.name : `${base}-split.zip`)
    } catch (e) { console.error(e); setError(c('exportError')) } finally { setBusy(false) }
  }

  const reset = () => { setSources([]); setPages([]); setSel(new Set()); setThumbs({}); rendering.current.clear() }
  const Tool = ({ title, onClick, disabled, children }: { title: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) => (
    <Button size="xs" variant="secondary" title={title} disabled={disabled} onClick={onClick}>{children}{title}</Button>
  )

  return (
    <PlannedTool toolId="pdf-organizer" formats={['PDF']} features={[]} hideDrop live wide>
      {!pages.length ? (
        <div className="mt-8 max-w-3xl"><DropZone accept=".pdf" re={/\.pdf$/i} multiple onFiles={(f) => void add(f)} label={c('drop')} hint={c('dropHint')} />{error && <p className="mt-3 text-xs text-red-500">{error}</p>}</div>
      ) : (
        <div className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center">
              <input type="file" accept=".pdf" multiple className="sr-only" onChange={(e) => { if (e.target.files) void add([...e.target.files]); e.target.value = '' }} />
              <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--color-border)] px-2.5 text-xs font-medium hover:bg-[var(--color-surface-raised)]"><FilePlus2 className="size-3.5" />{c('addPdf')}</span>
            </label>
            <Tool title={c('rotL')} onClick={() => rotate(-90)}><RotateCcw className="size-3.5" /></Tool>
            <Tool title={c('rotR')} onClick={() => rotate(90)}><RotateCw className="size-3.5" /></Tool>
            <Tool title={c('duplicate')} onClick={duplicate} disabled={!sel.size}><Copy className="size-3.5" /></Tool>
            <Tool title={c('delete')} onClick={remove} disabled={!sel.size}><Trash2 className="size-3.5" /></Tool>
            <button type="button" className="text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]" onClick={() => setSel(sel.size === pages.length ? new Set() : new Set(pages.map((p) => p.id)))}>{sel.size === pages.length ? c('none') : c('all')}</button>
            <span className="ml-auto text-xs text-[var(--color-text-tertiary)]">{pages.length} {c('pages')} · {sources.length} PDF · {fmtSize(sources.reduce((a, s) => a + s.bytes.length, 0))}{sel.size ? ` · ${sel.size} ${c('selected')}` : ''}</span>
            <button type="button" className="text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]" onClick={reset}>{c('clear')}</button>
          </div>

          <p className="text-xs text-[var(--color-text-tertiary)]">{c('hint')}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6" data-testid="pages">
            {pages.map((p, i) => {
              const th = thumbs[`${p.src}:${p.index}`]
              return (
                <div key={p.id} draggable onDragStart={() => (dragId.current = p.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => dragId.current && move(dragId.current, p.id)}
                  onClick={() => toggle(p.id)}
                  className={cn('group cursor-pointer rounded-lg border-2 p-1.5 text-center transition-colors', sel.has(p.id) ? 'border-[var(--color-accent)] bg-[var(--color-accent-light)]' : 'border-transparent hover:border-[var(--color-border)]')}>
                  <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded bg-white shadow-sm">
                    {th ? <img src={th} alt="" draggable={false} className="max-h-full max-w-full object-contain transition-transform" style={{ transform: `rotate(${p.rot}deg)` }} /> : <Loader2 className="size-4 animate-spin text-neutral-400" />}
                  </div>
                  <p className="mt-1.5 truncate text-[11px] text-[var(--color-text-secondary)]">{i + 1}{sources.length > 1 ? ` · ${sources.find((s) => s.id === p.src)?.name}` : ''}</p>
                </div>
              )
            })}
          </div>

          <Panel title={c('export')}>
            <div className="flex flex-wrap gap-1.5">
              <Chip active={mode === 'merge'} onClick={() => setMode('merge')}>{sources.length > 1 ? c('merge') : c('single')}</Chip>
              <Chip active={mode === 'every'} onClick={() => setMode('every')}>{c('splitEvery')}</Chip>
              <Chip active={mode === 'ranges'} onClick={() => setMode('ranges')}>{c('splitRanges')}</Chip>
              <Chip active={mode === 'selected'} onClick={() => setMode('selected')}>{c('extract')}</Chip>
            </div>
            <div className="mt-4 text-sm text-[var(--color-text-secondary)]">
              {mode === 'every' && <label className="flex items-center gap-3">{c('every')}<input type="number" min={1} value={every} onChange={(e) => setEvery(Math.max(1, +e.target.value || 1))} className="h-8 w-20 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2" />{c('pagesUnit')}</label>}
              {mode === 'ranges' && <label className="flex items-center gap-3">{c('ranges')}<input value={ranges} onChange={(e) => setRanges(e.target.value)} placeholder="1-3, 4-6, 7" className="h-8 flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2" /></label>}
              {mode === 'selected' && <p>{c('extractHint')}</p>}
              {mode === 'merge' && <p>{sources.length > 1 ? c('mergeHint') : c('singleHint')}</p>}
            </div>
            {error && <p className="mt-3 text-xs text-red-500">{error}</p>}
            <Button className="mt-4 h-10" disabled={busy} onClick={() => void exportAll()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{c('exportBtn')}</Button>
          </Panel>
        </div>
      )}
    </PlannedTool>
  )
}
