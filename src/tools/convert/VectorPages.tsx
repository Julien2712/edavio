import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PDFDocument } from 'pdf-lib'
import ImageTracer from 'imagetracerjs'
import { readPsd, type Layer } from 'ag-psd'
import { BatchTool, type OutFile } from '../planned/BatchTool'
import { baseName, canvasBlob, decodeImage, loadPdfJs } from '../shared/util'

const useC = () => { const { t } = useTranslation(); return (k: string) => (t as unknown as (k: string) => string)(`convert.${k}`) }

function Slider({ label, value, min, max, step = 1, onChange, suffix = '' }: { label: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void; suffix?: string }) {
  return (
    <label className="flex items-center gap-3 text-sm text-[var(--color-text-secondary)]">
      <span className="w-36 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} className="flex-1 accent-[var(--color-accent)]" />
      <span className="w-14 text-right tabular-nums">{value}{suffix}</span>
    </label>
  )
}

const pdfFromCanvas = async (cv: HTMLCanvasElement) => {
  const pdf = await PDFDocument.create()
  const img = await pdf.embedPng(await (await canvasBlob(cv, 'image/png')).arrayBuffer())
  pdf.addPage([cv.width * 0.75, cv.height * 0.75]).drawImage(img, { x: 0, y: 0, width: cv.width * 0.75, height: cv.height * 0.75 })
  return new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' })
}

// ── PSD → PNG / JPG / PDF / one PNG per layer ────────────────────────────────

function flatten(layers: Layer[] | undefined, path = ''): { name: string; canvas: HTMLCanvasElement }[] {
  const out: { name: string; canvas: HTMLCanvasElement }[] = []
  for (const l of layers ?? []) {
    const name = `${path}${(l.name || 'layer').replace(/[\\/:*?"<>|]+/g, '_')}`
    if (l.children) out.push(...flatten(l.children, `${name}-`))
    else if (l.canvas) out.push({ name, canvas: l.canvas as HTMLCanvasElement })
  }
  return out
}

export function PsdConverterPage() {
  const c = useC()
  return (
    <BatchTool toolId="psd-converter" formats={['PSD', 'PSB']} re={/\.ps[db]$/i} hint={c('psdHint')}
      outputs={[{ id: 'png', label: 'PNG' }, { id: 'jpg', label: 'JPG' }, { id: 'pdf', label: 'PDF' }, { id: 'layers', label: c('psdLayers') }]}
      run={async (file, out, progress) => {
        const psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true, skipLayerImageData: out !== 'layers' })
        progress(0.5)
        const base = baseName(file.name)
        if (out === 'layers') {
          const layers = flatten(psd.children)
          if (!layers.length) throw new Error('no layers')
          const files: OutFile[] = []
          for (const [i, l] of layers.entries()) files.push({ name: `${base}/${String(i + 1).padStart(2, '0')}-${l.name}.png`, blob: await canvasBlob(l.canvas, 'image/png') })
          return files
        }
        const src = psd.canvas as HTMLCanvasElement | undefined
        if (!src) throw new Error('no composite')
        const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height
        const g = cv.getContext('2d')!
        if (out !== 'png') { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height) }
        g.drawImage(src, 0, 0)
        if (out === 'pdf') return [{ name: `${base}.pdf`, blob: await pdfFromCanvas(cv) }]
        return [{ name: `${base}.${out}`, blob: await canvasBlob(cv, out === 'jpg' ? 'image/jpeg' : 'image/png', 0.92) }]
      }}
    />
  )
}

// ── Image → SVG (vectorisation) ──────────────────────────────────────────────

const PRESETS: Record<string, Record<string, unknown>> = {
  colors: { numberofcolors: 16, ltres: 1, qtres: 1, pathomit: 8, colorsampling: 2, blurradius: 0 },
  bw: { numberofcolors: 2, ltres: 1, qtres: 1, pathomit: 8, colorsampling: 0, pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], blurradius: 1 },
}

export function ImageTracePage() {
  const c = useC()
  const [mode, setMode] = useState<'colors' | 'bw'>('colors')
  const [colors, setColors] = useState(16)
  const [detail, setDetail] = useState(1)
  const [maxSide, setMaxSide] = useState(1200)
  return (
    <BatchTool toolId="image-trace" formats={['PNG', 'JPG', 'WEBP', 'BMP', 'GIF']} re={/\.(jpe?g|png|webp|bmp|gif)$/i} hint={c('traceHint')}
      outputs={[{ id: 'svg', label: 'SVG' }]}
      options={() => (
        <div className="space-y-3">
          <div className="flex gap-2 text-sm">
            {(['colors', 'bw'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
                className={`rounded-lg border px-3 py-1.5 ${mode === m ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-[var(--color-text-primary)]' : 'border-[var(--color-border)] text-[var(--color-text-secondary)]'}`}>{c(m === 'colors' ? 'traceColors' : 'traceBw')}</button>
            ))}
          </div>
          {mode === 'colors' && <Slider label={c('traceNumColors')} value={colors} min={2} max={64} onChange={setColors} />}
          <Slider label={c('traceDetail')} value={detail} min={1} max={8} onChange={setDetail} />
          <Slider label={c('maxSide')} value={maxSide} min={400} max={2400} step={100} onChange={setMaxSide} suffix=" px" />
        </div>
      )}
      run={async (file, _out, progress) => {
        const bmp = await decodeImage(file)
        const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
        const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k)
        const g = cv.getContext('2d', { willReadFrequently: true })!
        g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height)
        progress(0.3)
        await new Promise((r) => setTimeout(r, 30))
        const opts = { ...PRESETS[mode], ...(mode === 'colors' ? { numberofcolors: colors } : {}), ltres: detail, qtres: detail, viewbox: true, desc: false }
        const svg = ImageTracer.imagedataToSVG(g.getImageData(0, 0, cv.width, cv.height), opts)
        return [{ name: `${baseName(file.name)}.svg`, blob: new Blob([svg], { type: 'image/svg+xml' }) }]
      }}
    />
  )
}

// ── PDF → SVG ────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function PdfSvgPage() {
  const c = useC()
  const [scale, setScale] = useState(2)
  return (
    <BatchTool toolId="pdf-svg" formats={['PDF']} re={/\.pdf$/i} hint={c('pdfSvgHint')}
      outputs={[{ id: 'svg', label: 'SVG' }]}
      options={() => <Slider label={c('resolution')} value={scale} min={1} max={4} step={0.5} onChange={setScale} suffix="×" />}
      run={async (file, _out, progress) => {
        const pdfjs = await loadPdfJs()
        const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
        const files: OutFile[] = []
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n)
          const vp = page.getViewport({ scale: 1 })
          const hi = page.getViewport({ scale })
          const cv = document.createElement('canvas'); cv.width = Math.ceil(hi.width); cv.height = Math.ceil(hi.height)
          await page.render({ canvas: cv, canvasContext: cv.getContext('2d')!, viewport: hi, background: '#ffffff' }).promise
          // searchable text layer, drawn invisibly over the page image
          const tc = await page.getTextContent()
          const texts = tc.items.flatMap((it) => {
            if (!('str' in it) || !it.str.trim()) return []
            const m = pdfjs.Util.transform(vp.transform, it.transform)
            const size = Math.hypot(m[2]!, m[3]!)
            return [`<text x="${m[4]!.toFixed(2)}" y="${m[5]!.toFixed(2)}" font-size="${size.toFixed(2)}" fill="transparent">${esc(it.str)}</text>`]
          })
          const png = cv.toDataURL('image/png')
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${vp.width}" height="${vp.height}" viewBox="0 0 ${vp.width} ${vp.height}"><image width="${vp.width}" height="${vp.height}" xlink:href="${png}"/>${texts.join('')}</svg>`
          files.push({ name: doc.numPages === 1 ? `${baseName(file.name)}.svg` : `${baseName(file.name)}-${String(n).padStart(3, '0')}.svg`, blob: new Blob([svg], { type: 'image/svg+xml' }) })
          progress(n / doc.numPages)
        }
        return files
      }}
    />
  )
}
