import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib'
import { editablePdfBytes, isPasswordError } from '../shared/pdfCrypto'
import { drawableText, pageView } from '../shared/pdfDraw'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, loadPdfJs, saveBlob, zipFiles } from '../shared/util'
import { Chip, DropZone, FileList, Panel } from './ui'

const LANGS = [['fra', 'Français'], ['eng', 'English']] as const
const asset = (p: string) => new URL(`tesseract/${p}`, document.baseURI).toString().replace(/\/$/, '')

export default function PdfOcrPage() {
  const { t } = useTranslation()
  const c = (k: string) => (t as unknown as (k: string) => string)(`pdftools.ocr.${k}`)
  const [files, setFiles] = useState<File[]>([])
  const [langs, setLangs] = useState<string[]>(['fra', 'eng'])
  const [scale, setScale] = useState(2)
  const [state, setState] = useState<{ page: number; total: number; ratio: number; file: number } | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const cancel = useRef(false)

  const run = async () => {
    cancel.current = false; setMsg(null); setState({ page: 0, total: 0, ratio: 0, file: 0 })
    let worker: import('tesseract.js').Worker | null = null
    try {
      const [{ createWorker }, pdfjs] = await Promise.all([import('tesseract.js'), loadPdfJs()])
      worker = await createWorker(langs.join('+'), 1, {
        workerPath: asset('worker.min.js'), corePath: asset(''), langPath: asset('lang'), workerBlobURL: false,
        logger: (m) => { if (m.status === 'recognizing text') setState((s) => (s ? { ...s, ratio: m.progress } : s)) },
      })
      const results: { name: string; blob: Blob }[] = []
      let words = 0
      for (let fi = 0; fi < files.length; fi++) {
        const file = files[fi]!
        const bytes = await editablePdfBytes(new Uint8Array(await file.arrayBuffer()))
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise
        const out = await PDFDocument.load(bytes)
        const font = await out.embedFont(StandardFonts.Helvetica)
        for (let p = 1; p <= doc.numPages; p++) {
          if (cancel.current) throw new Error('cancelled')
          setState({ page: p, total: doc.numPages, ratio: 0, file: fi })
          const page = await doc.getPage(p)
          const vp = page.getViewport({ scale })
          const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height)
          const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height)
          await page.render({ canvasContext: g, viewport: vp, canvas: cv }).promise
          const { data } = await worker.recognize(cv, {}, { blocks: true })
          const target = out.getPage(p - 1)
          const { width: pw, height: ph, rotation, toPdf } = pageView(target)
          const kx = pw / cv.width, ky = ph / cv.height
          for (const block of data.blocks ?? []) for (const para of block.paragraphs) for (const line of para.lines) for (const w of line.words) {
            const text = drawableText(w.text, font)
            if (!text.trim() || w.confidence < 30) continue
            const h = (w.bbox.y1 - w.bbox.y0) * ky
            const size = Math.max(4, h * 0.85)
            // invisible text (opacity 0) placed on the recognised word, scaled to its width
            const natural = font.widthOfTextAtSize(text, size)
            const wantW = (w.bbox.x1 - w.bbox.x0) * kx
            const [x, y] = toPdf(w.bbox.x0 * kx, w.bbox.y1 * ky - h * 0.15)
            target.drawText(text, { x, y, rotate: degrees(rotation), size: natural > 0 && Math.abs(natural - wantW) / wantW > 0.35 ? Math.max(3, size * (wantW / natural)) : size, font, opacity: 0 })
            words++
          }
        }
        results.push({ name: `${baseName(file.name)}-ocr.pdf`, blob: new Blob([(await out.save()) as BlobPart], { type: 'application/pdf' }) })
      }
      if (results.length === 1) saveBlob(results[0]!.blob, results[0]!.name)
      else saveBlob(await zipFiles(results), 'ocr-pdfs.zip')
      setMsg({ ok: true, text: `${c('done')} (${words} ${c('words')})` })
    } catch (e) {
      if ((e as Error).message !== 'cancelled') { console.error(e); setMsg({ ok: false, text: isPasswordError(e) ? (t as unknown as (k: string) => string)('compressor.encrypted') : c('error') }) }
    } finally { await worker?.terminate(); setState(null) }
  }

  return (
    <PlannedTool toolId="pdf-ocr" formats={['PDF']} features={[]} hideDrop live>
      <div className="mt-8 space-y-5">
        {files.length > 0 && <FileList files={files} onRemove={(i) => setFiles((l) => l.filter((_, j) => j !== i))} disabled={!!state} />}
        {!state && <DropZone accept=".pdf" re={/\.pdf$/i} multiple compact={files.length > 0} onFiles={(f) => { setFiles((l) => [...l, ...f]); setMsg(null) }} label={c('drop')} hint={c('hint')} />}
        <fieldset disabled={!!state} className="space-y-5 disabled:opacity-60">
          <Panel title={c('languages')}>
            <div className="flex flex-wrap gap-1.5">{LANGS.map(([id, label]) => <Chip key={id} active={langs.includes(id)} onClick={() => setLangs((l) => (l.includes(id) ? (l.length > 1 ? l.filter((x) => x !== id) : l) : [...l, id]))}>{label}</Chip>)}</div>
            <div className="mt-4 flex items-center gap-3 text-sm text-[var(--color-text-secondary)]">
              <span className="w-36 shrink-0">{c('precision')}</span>
              {([[1.5, c('fast')], [2, c('balanced')], [3, c('precise')]] as const).map(([v, l]) => <Chip key={v} active={scale === v} onClick={() => setScale(v)}>{l}</Chip>)}
            </div>
          </Panel>
        </fieldset>
        <p className="text-xs text-[var(--color-text-tertiary)]">{c('note')}</p>
        {state && (
          <div className="rounded-xl border border-[var(--color-border)] p-4">
            <div className="flex items-center gap-3 text-sm"><Loader2 className="size-4 animate-spin text-[var(--color-accent)]" /><span className="flex-1">{state.total ? `${files.length > 1 ? `${state.file + 1}/${files.length} · ` : ''}${c('page')} ${state.page} / ${state.total}` : c('loading')}</span><Button size="xs" variant="secondary" onClick={() => (cancel.current = true)}>{c('cancel')}</Button></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded bg-[var(--color-border)]"><div className="h-full bg-[var(--color-accent)] transition-all" style={{ width: `${state.total ? ((state.file + (state.page - 1 + state.ratio) / state.total) / files.length) * 100 : 0}%` }} /></div>
          </div>
        )}
        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>}
        <Button className="h-10 w-full" disabled={!files.length || !!state} onClick={() => void run()}><Download className="size-4" />{c('run')}</Button>
      </div>
    </PlannedTool>
  )
}
