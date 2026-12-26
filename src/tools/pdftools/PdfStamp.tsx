import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import { editablePdfBytes, isPasswordError } from '../shared/pdfCrypto'
import { fontSource, pageView } from '../shared/pdfDraw'
import { Download, Eraser, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, saveBlob, zipFiles } from '../shared/util'
import { parseRanges } from './ranges'
import { Chip, DropZone, FileList, Panel } from './ui'

export type StampMode = 'watermark' | 'numbers' | 'sign'

const hexRgb = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const POS = ['tl', 'tc', 'tr', 'bl', 'bc', 'br'] as const
type Pos = (typeof POS)[number]

/** Bottom-left corner of the content, in displayed coordinates (y down) */
function place(pos: Pos, pw: number, ph: number, w: number, h: number, m = 28) {
  const x = pos.endsWith('l') ? m : pos.endsWith('r') ? pw - w - m : (pw - w) / 2
  const y = pos.startsWith('t') ? m + h : ph - m
  return { x, y }
}

export default function PdfStampPage({ mode }: { mode: StampMode }) {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, string | number>) => (t as unknown as (k: string, o?: Record<string, string | number>) => string)(`pdftools.stamp.${k}`, o)
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // watermark
  const [text, setText] = useState(() => t('tools.pdfEditor.stamps.confidential'))
  const [size, setSize] = useState(64)
  const [opacity, setOpacity] = useState(0.18)
  const [angle, setAngle] = useState(45)
  const [color, setColor] = useState('#888888')
  const [rows, setRows] = useState(1)
  const [cols, setCols] = useState(1)
  // numbers
  const [fmt, setFmt] = useState('{n} / {total}')
  const [start, setStart] = useState(1)
  const [pos, setPos] = useState<Pos>('bc')
  const [skipFirst, setSkipFirst] = useState(false)
  // signature
  const [sigKind, setSigKind] = useState<'draw' | 'type'>('draw')
  const [typed, setTyped] = useState('')
  const [sigPages, setSigPages] = useState('last')
  const [sigW, setSigW] = useState(160)
  const pad = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  useEffect(() => {
    const cv = pad.current; if (!cv) return
    const g = cv.getContext('2d')!
    g.lineWidth = 2.4; g.lineCap = 'round'; g.strokeStyle = '#111'
  }, [sigKind])
  const pt = (e: React.PointerEvent) => { const r = pad.current!.getBoundingClientRect(); return [(e.clientX - r.left) * (pad.current!.width / r.width), (e.clientY - r.top) * (pad.current!.height / r.height)] as const }
  const clearPad = () => { const cv = pad.current; if (cv) cv.getContext('2d')!.clearRect(0, 0, cv.width, cv.height) }
  const padEmpty = () => { const cv = pad.current!; const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return false; return true }

  const sigPng = async (): Promise<Uint8Array> => {
    let cv = pad.current!
    if (sigKind === 'type') {
      cv = document.createElement('canvas'); cv.width = 600; cv.height = 180
      const g = cv.getContext('2d')!; g.font = 'italic 84px "Segoe Script","Brush Script MT","Snell Roundhand",cursive'; g.fillStyle = '#111'; g.textBaseline = 'middle'
      g.fillText(typed, 12, 95, 576)
    }
    return new Uint8Array(await (await new Promise<Blob>((r) => cv.toBlob((b) => r(b!), 'image/png'))).arrayBuffer())
  }

  const valid = files.length > 0 && (mode === 'watermark' ? text.trim().length > 0 : mode === 'sign' ? (sigKind === 'type' ? typed.trim().length > 0 : true) : true)

  const run = async () => {
    if (mode === 'sign' && sigKind === 'draw' && padEmpty()) { setMsg({ ok: false, text: c('drawFirst') }); return }
    setBusy(true); setMsg(null)
    try {
      const png = mode === 'sign' ? await sigPng() : null
      const outs: { name: string; blob: Blob }[] = []
      for (const f of files) {
        const doc = await PDFDocument.load(await editablePdfBytes(new Uint8Array(await f.arrayBuffer())))
        const pages = doc.getPages()
        const pickFont = fontSource(doc)
        if (mode === 'watermark') {
          const { font, text: label } = await pickFont(text, StandardFonts.HelveticaBold, null, true)
          const nRows = Math.max(1, rows), nCols = Math.max(1, cols)
          const a = (angle * Math.PI) / 180
          const fillColor = hexRgb(color)
          pages.forEach((p) => {
            const { width, height, rotation, toPdf } = pageView(p)
            const cellW = width / nCols, cellH = height / nRows
            for (let r = 0; r < nRows; r++) {
              for (let col = 0; col < nCols; col++) {
                let s = size
                if (nRows > 1 || nCols > 1) {
                  // shrink the tile so it fits its cell without overlapping its neighbours
                  while (s > 6) {
                    const tw = font.widthOfTextAtSize(label, s)
                    const bboxW = Math.abs(tw * Math.cos(a)) + Math.abs(s * Math.sin(a))
                    const bboxH = Math.abs(tw * Math.sin(a)) + Math.abs(s * Math.cos(a))
                    if (bboxW <= cellW * 0.92 && bboxH <= cellH * 0.92) break
                    s -= 1
                  }
                }
                const w = font.widthOfTextAtSize(label, s)
                const cx = cellW * (col + 0.5)
                const cy = cellH * (r + 0.5)
                // centre the rotated text on its tile
                const [x, y] = toPdf(cx - (w / 2) * Math.cos(a) + (s / 3) * Math.sin(a), cy + (w / 2) * Math.sin(a) + (s / 3) * Math.cos(a))
                p.drawText(label, { x, y, size: s, font, color: fillColor, opacity, rotate: degrees(angle + rotation) })
              }
            }
          })
        } else if (mode === 'numbers') {
          for (const [i, p] of pages.entries()) {
            if (skipFirst && i === 0) continue
            const { font: reg, text: label } = await pickFont(fmt.replaceAll('{n}', String(i + start)).replaceAll('{total}', String(pages.length + start - 1)), StandardFonts.Helvetica)
            const { width, height, rotation, toPdf } = pageView(p)
            const w = reg.widthOfTextAtSize(label, 10)
            const at = place(pos, width, height, w, 10)
            const [x, y] = toPdf(at.x, at.y)
            p.drawText(label, { x, y, size: 10, font: reg, color: rgb(0.2, 0.2, 0.2), rotate: degrees(rotation) })
          }
        } else if (png) {
          const img = await doc.embedPng(png)
          const idx = sigPages === 'all' ? pages.map((_, i) => i) : sigPages === 'first' ? [0] : sigPages === 'last' ? [pages.length - 1] : parseRanges(sigPages, pages.length).flat().map((n) => n - 1)
          if (!idx.length) { setMsg({ ok: false, text: c('badPages', { name: f.name, n: pages.length }) }); return }
          for (const i of new Set(idx)) {
            const p = pages[i]!; const { width, height, rotation, toPdf } = pageView(p)
            const h = (sigW * img.height) / img.width
            const at = place(pos, width, height, sigW, h, 36)
            const [x, y] = toPdf(at.x, at.y)
            p.drawImage(img, { x, y, width: sigW, height: h, rotate: degrees(rotation) })
          }
        }
        outs.push({ name: `${baseName(f.name)}-${mode === 'watermark' ? 'watermark' : mode === 'numbers' ? 'numbered' : 'signed'}.pdf`, blob: new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' }) })
      }
      if (outs.length === 1) saveBlob(outs[0]!.blob, outs[0]!.name)
      else saveBlob(await zipFiles(outs), 'pdfs.zip')
      setMsg({ ok: true, text: c('done') })
    } catch (e) { console.error(e); setMsg({ ok: false, text: isPasswordError(e) ? (t as unknown as (k: string) => string)('compressor.encrypted') : c('error') }) } finally { setBusy(false) }
  }

  const field = 'h-10 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm outline-none focus:border-[var(--color-accent)]'
  const row = 'flex items-center gap-3 text-sm text-[var(--color-text-secondary)]'
  const toolId = mode === 'watermark' ? 'pdf-watermark' : mode === 'numbers' ? 'pdf-numbers' : 'pdf-sign'
  const PosPicker = (
    <div className="grid w-40 grid-cols-3 gap-1" role="group" aria-label={c('position')}>
      {POS.map((p) => <button key={p} type="button" aria-pressed={pos === p} onClick={() => setPos(p)} className={`h-7 rounded border text-xs ${pos === p ? 'border-[var(--color-accent)] bg-[var(--color-accent-light)] text-[var(--color-accent)]' : 'border-[var(--color-border)] text-[var(--color-text-tertiary)]'}`}>{p.startsWith('t') ? '▔' : '▁'}{p.endsWith('l') ? '◂' : p.endsWith('r') ? '▸' : '•'}</button>)}
    </div>
  )
  return (
    <PlannedTool toolId={toolId} formats={['PDF']} features={[]} hideDrop live>
      <div className="mt-8 space-y-5">
        {files.length > 0 && <FileList files={files} onRemove={(i) => setFiles((l) => l.filter((_, j) => j !== i))} disabled={busy} />}
        <DropZone accept=".pdf" re={/\.pdf$/i} multiple compact={files.length > 0} onFiles={(f) => { setFiles((l) => [...l, ...f]); setMsg(null) }} label={c('drop')} hint="PDF" />

        {mode === 'watermark' && (
          <Panel title={c('watermark')}>
            <div className="space-y-4">
              <input value={text} onChange={(e) => setText(e.target.value)} aria-label={c('text')} placeholder={c('text')} className={field} />
              <label className={row}><span className="w-28 shrink-0">{c('size')}</span><input type="range" min={20} max={140} value={size} onChange={(e) => setSize(+e.target.value)} className="flex-1 accent-[var(--color-accent)]" /><span className="w-10 text-right">{size}</span></label>
              <label className={row}><span className="w-28 shrink-0">{c('opacity')}</span><input type="range" min={5} max={100} value={opacity * 100} onChange={(e) => setOpacity(+e.target.value / 100)} className="flex-1 accent-[var(--color-accent)]" /><span className="w-10 text-right">{Math.round(opacity * 100)}%</span></label>
              <label className={row}><span className="w-28 shrink-0">{c('angle')}</span><input type="range" min={0} max={90} value={angle} onChange={(e) => setAngle(+e.target.value)} className="flex-1 accent-[var(--color-accent)]" /><span className="w-10 text-right">{angle}°</span></label>
              <label className={row}><span className="w-28 shrink-0">{c('color')}</span><input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-12 cursor-pointer rounded border border-[var(--color-border)]" /></label>
              <div className="flex items-center gap-3 text-sm text-[var(--color-text-secondary)]">
                <label className="flex items-center gap-2">{c('rows')}<input type="number" min={1} max={12} value={rows} onChange={(e) => setRows(Math.min(12, Math.max(1, +e.target.value || 1)))} className="h-9 w-16 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2" /></label>
                <label className="flex items-center gap-2">{c('cols')}<input type="number" min={1} max={12} value={cols} onChange={(e) => setCols(Math.min(12, Math.max(1, +e.target.value || 1)))} className="h-9 w-16 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2" /></label>
                <span className="text-xs text-[var(--color-text-tertiary)]">{c('repeatTotal', { n: rows * cols })}</span>
              </div>
            </div>
          </Panel>
        )}

        {mode === 'numbers' && (
          <Panel title={c('numbers')}>
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">{['{n}', '{n} / {total}', 'Page {n}', 'Page {n} / {total}', '- {n} -'].map((f) => <Chip key={f} active={fmt === f} onClick={() => setFmt(f)}>{f}</Chip>)}</div>
              <label className={row}><span className="w-28 shrink-0">{c('start')}</span><input type="number" min={0} value={start} onChange={(e) => setStart(Math.max(0, +e.target.value || 0))} className="h-9 w-24 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2" /></label>
              <div className={row}><span className="w-28 shrink-0">{c('position')}</span>{PosPicker}</div>
              <label className={row}><input type="checkbox" checked={skipFirst} onChange={(e) => setSkipFirst(e.target.checked)} className="accent-[var(--color-accent)]" />{c('skipFirst')}</label>
            </div>
          </Panel>
        )}

        {mode === 'sign' && (
          <Panel title={c('signature')}>
            <div className="space-y-4">
              <div className="flex gap-1.5"><Chip active={sigKind === 'draw'} onClick={() => setSigKind('draw')}>{c('draw')}</Chip><Chip active={sigKind === 'type'} onClick={() => setSigKind('type')}>{c('type')}</Chip></div>
              {sigKind === 'draw' ? (
                <div>
                  <canvas ref={pad} width={600} height={180} aria-label={c('draw')} className="w-full touch-none rounded-lg border border-[var(--color-border)] bg-white"
                    onPointerDown={(e) => { drawing.current = true; pad.current!.setPointerCapture(e.pointerId); const g = pad.current!.getContext('2d')!; const [x, y] = pt(e); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 0.1, y); g.stroke() }}
                    onPointerMove={(e) => { if (!drawing.current) return; const g = pad.current!.getContext('2d')!; const [x, y] = pt(e); g.lineTo(x, y); g.stroke() }}
                    onPointerUp={() => { drawing.current = false }} />
                  <button type="button" onClick={clearPad} className="mt-2 inline-flex items-center gap-1 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"><Eraser className="size-3.5" />{c('clear')}</button>
                </div>
              ) : <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={c('typePh')} aria-label={c('type')} className={field} style={{ fontFamily: '"Segoe Script","Brush Script MT",cursive', fontStyle: 'italic', fontSize: 22 }} />}
              <label className={row}><span className="w-28 shrink-0">{c('size')}</span><input type="range" min={80} max={320} value={sigW} onChange={(e) => setSigW(+e.target.value)} className="flex-1 accent-[var(--color-accent)]" /></label>
              <div className={row}><span className="w-28 shrink-0">{c('position')}</span>{PosPicker}</div>
              <div className={row}><span className="w-28 shrink-0">{c('pages')}</span>
                <div className="flex flex-wrap items-center gap-1.5">{(['last', 'first', 'all'] as const).map((k) => <Chip key={k} active={sigPages === k} onClick={() => setSigPages(k)}>{c(k)}</Chip>)}
                  <input value={['last', 'first', 'all'].includes(sigPages) ? '' : sigPages} onChange={(e) => setSigPages(e.target.value || 'last')} placeholder="1-3, 5" aria-label={c('pages')} className="h-9 w-28 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2" /></div></div>
              <p className="text-xs text-[var(--color-text-tertiary)]">{c('signNote')}</p>
            </div>
          </Panel>
        )}

        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>}
        <Button className="h-10 w-full" disabled={!valid || busy} onClick={() => void run()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{c('run')}</Button>
      </div>
    </PlannedTool>
  )
}

export const PdfWatermarkPage = () => <PdfStampPage mode="watermark" />
export const PdfNumbersPage = () => <PdfStampPage mode="numbers" />
export const PdfSignPage = () => <PdfStampPage mode="sign" />
