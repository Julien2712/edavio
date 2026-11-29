import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { loadPdfJs } from '../shared/util'
import { Chip, DropZone, Panel } from './ui'

interface PageDiff { page: number; ratio: number; a: string; b: string; diff: string; missing?: 'a' | 'b' }

type Doc = Awaited<ReturnType<Awaited<ReturnType<typeof loadPdfJs>>['getDocument']>['promise']>

async function render(doc: Doc, n: number, width: number) {
  const page = await doc.getPage(n)
  const base = page.getViewport({ scale: 1 })
  const vp = page.getViewport({ scale: width / base.width })
  const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height)
  const g = cv.getContext('2d', { willReadFrequently: true })!
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height)
  await page.render({ canvasContext: g, viewport: vp, canvas: cv }).promise
  return cv
}

/** Visual comparison of two PDFs, page by page: changed pixels are painted red over the faded second version. */
export default function PdfComparePage() {
  const { t } = useTranslation()
  const c = (k: string) => (t as unknown as (k: string) => string)(`pdftools.compare.${k}`)
  const [fa, setFa] = useState<File | null>(null)
  const [fb, setFb] = useState<File | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [res, setRes] = useState<PageDiff[] | null>(null)
  const [only, setOnly] = useState(true)
  const [view, setView] = useState<'diff' | 'side'>('diff')
  const cancel = useRef(false)

  const run = async () => {
    cancel.current = false; setRes(null); setBusy(c('loading'))
    try {
      const pdfjs = await loadPdfJs()
      const [da, db] = await Promise.all([fa!, fb!].map(async (f) => pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise))
      const total = Math.max(da!.numPages, db!.numPages)
      const out: PageDiff[] = []
      for (let n = 1; n <= total; n++) {
        if (cancel.current) break
        setBusy(`${c('page')} ${n} / ${total}`)
        if (n > da!.numPages || n > db!.numPages) {
          const ca = n <= da!.numPages ? await render(da!, n, 420) : null, cb = n <= db!.numPages ? await render(db!, n, 420) : null
          out.push({ page: n, ratio: 1, a: ca?.toDataURL() ?? '', b: cb?.toDataURL() ?? '', diff: (ca ?? cb)!.toDataURL(), missing: ca ? 'b' : 'a' })
          continue
        }
        const ca = await render(da!, n, 600)
        const cb = await render(db!, n, 600)
        const w = Math.max(ca.width, cb.width), h = Math.max(ca.height, cb.height)
        const norm = (cv: HTMLCanvasElement) => { const x = document.createElement('canvas'); x.width = w; x.height = h; const g = x.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(cv, 0, 0); return g.getImageData(0, 0, w, h) }
        const ia = norm(ca), ib = norm(cb)
        const dc = document.createElement('canvas'); dc.width = w; dc.height = h
        const dg = dc.getContext('2d')!
        const od = dg.createImageData(w, h)
        let changed = 0
        for (let i = 0; i < ia.data.length; i += 4) {
          const d = Math.abs(ia.data[i]! - ib.data[i]!) + Math.abs(ia.data[i + 1]! - ib.data[i + 1]!) + Math.abs(ia.data[i + 2]! - ib.data[i + 2]!)
          if (d > 60) { od.data[i] = 220; od.data[i + 1] = 38; od.data[i + 2] = 38; od.data[i + 3] = 255; changed++ }
          else { const v = 255 - (255 - (ib.data[i]! + ib.data[i + 1]! + ib.data[i + 2]!) / 3) * 0.35; od.data[i] = od.data[i + 1] = od.data[i + 2] = v; od.data[i + 3] = 255 }
        }
        dg.putImageData(od, 0, 0)
        out.push({ page: n, ratio: changed / (w * h), a: ca.toDataURL('image/jpeg', 0.8), b: cb.toDataURL('image/jpeg', 0.8), diff: dc.toDataURL('image/jpeg', 0.85) })
      }
      setRes(out)
    } catch (e) { console.error(e); setRes([]) } finally { setBusy(null) }
  }

  const changedPages = res?.filter((r) => r.ratio > 0.00002) ?? []
  const shown = res ? (only ? changedPages : res) : []
  const slot = (label: string, f: File | null, set: (f: File | null) => void) => (
    <div className="min-w-0 flex-1">
      <p className="mb-2 text-xs font-medium uppercase tracking-wider text-[var(--color-text-tertiary)]">{label}</p>
      {f ? (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--color-border)] px-4 py-3 text-sm"><span className="min-w-0 flex-1 truncate font-medium">{f.name}</span><button type="button" className="text-xs text-[var(--color-text-secondary)]" onClick={() => { set(null); setRes(null) }}>{c('change')}</button></div>
      ) : <DropZone compact accept=".pdf" re={/\.pdf$/i} onFiles={(x) => set(x[0]!)} label={c('drop')} />}
    </div>
  )
  return (
    <PlannedTool toolId="pdf-compare" formats={['PDF']} features={[]} hideDrop live wide>
      <div className="mt-8 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row">{slot(c('original'), fa, setFa)}{slot(c('modified'), fb, setFb)}</div>
        <Button className="h-10 w-full" disabled={!fa || !fb || !!busy} onClick={() => void run()}>{busy ? <><Loader2 className="size-4 animate-spin" />{busy}</> : c('run')}</Button>
        {busy && <button type="button" className="text-xs text-[var(--color-text-secondary)]" onClick={() => (cancel.current = true)}>{c('cancel')}</button>}
        {res && (
          <Panel title={res.length ? `${changedPages.length} / ${res.length} ${c('pagesChanged')}` : c('error')}>
            {res.length > 0 && (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-1.5">
                  <Chip active={view === 'diff'} onClick={() => setView('diff')}>{c('overlay')}</Chip><Chip active={view === 'side'} onClick={() => setView('side')}>{c('side')}</Chip>
                  <label className="ml-auto flex items-center gap-2 text-sm text-[var(--color-text-secondary)]"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} className="accent-[var(--color-accent)]" />{c('onlyChanged')}</label>
                </div>
                {shown.length === 0 && <p className="text-sm text-emerald-600">{c('identical')}</p>}
                <div className="space-y-6">
                  {shown.map((r) => (
                    <div key={r.page}>
                      <p className="mb-2 text-sm font-medium">{c('page')} {r.page}{r.missing ? ` · ${r.missing === 'a' ? c('addedPage') : c('removedPage')}` : ` · ${(r.ratio * 100).toFixed(2)} %`}</p>
                      {view === 'diff' ? <img src={r.diff} alt="" className="max-h-[70vh] rounded border border-[var(--color-border)]" /> : (
                        <div className="grid grid-cols-2 gap-3">{[r.a, r.b].map((s, i) => s ? <img key={i} src={s} alt="" className="w-full rounded border border-[var(--color-border)]" /> : <div key={i} className="rounded border border-dashed border-[var(--color-border)]" />)}</div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </Panel>
        )}
      </div>
    </PlannedTool>
  )
}
