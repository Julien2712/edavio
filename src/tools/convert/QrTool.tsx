import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
import { Copy, Download, ExternalLink, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { Chip, DropZone, Panel } from '../pdftools/ui'
import { saveBlob } from '../shared/util'

export default function QrToolPage() {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, string | number>) => (t as unknown as (k: string, o?: Record<string, string | number>) => string)(`convert.qr.${k}`, o)
  const [tab, setTab] = useState<'generate' | 'scan'>('generate')

  // ── generate ──
  const [text, setText] = useState('https://')
  const [size, setSize] = useState(320)
  const [level, setLevel] = useState<'L' | 'M' | 'Q' | 'H'>('M')
  const [fg, setFg] = useState('#111111')
  const [bg, setBg] = useState('#ffffff')
  const [dataUrl, setDataUrl] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (tab !== 'generate' || !text.trim() || !canvasRef.current) { setDataUrl(''); return }
    let cancelled = false
    void QRCode.toDataURL(text, { width: size, margin: 2, errorCorrectionLevel: level, color: { dark: fg, light: bg } })
      .then((url) => { if (!cancelled) setDataUrl(url) })
      .catch(() => { if (!cancelled) setDataUrl('') })
    return () => { cancelled = true }
  }, [tab, text, size, level, fg, bg])

  const downloadPng = () => { if (dataUrl) fetch(dataUrl).then((r) => r.blob()).then((b) => saveBlob(b, 'qrcode.png')) }
  const downloadSvg = async () => {
    const svg = await QRCode.toString(text, { type: 'svg', margin: 2, errorCorrectionLevel: level, color: { dark: fg, light: bg } })
    saveBlob(new Blob([svg], { type: 'image/svg+xml' }), 'qrcode.svg')
  }

  // ── scan ──
  const [scanned, setScanned] = useState<string | null>(null)
  const [scanBusy, setScanBusy] = useState(false)
  const [scanMsg, setScanMsg] = useState<string | null>(null)

  const scan = async (file: File) => {
    setScanBusy(true); setScanned(null); setScanMsg(null)
    try {
      const bmp = await createImageBitmap(file)
      const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height
      const g = cv.getContext('2d', { willReadFrequently: true })!
      g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height) // codes on a transparent background
      g.drawImage(bmp, 0, 0)
      const data = g.getImageData(0, 0, cv.width, cv.height)
      const code = jsQR(data.data, data.width, data.height)
      if (code) setScanned(code.data)
      else setScanMsg(c('notFound'))
    } catch (e) { console.error(e); setScanMsg(c('error')) } finally { setScanBusy(false) }
  }

  const isUrl = scanned ? /^https?:\/\//i.test(scanned) : false
  const row = 'flex items-center gap-3 text-sm text-[var(--color-text-secondary)]'

  return (
    <PlannedTool toolId="qr-tool" formats={['PNG', 'SVG', 'JPG']} features={[]} hideDrop live>
      <div className="mt-8 space-y-5">
        <div className="flex gap-1.5"><Chip active={tab === 'generate'} onClick={() => setTab('generate')}>{c('generate')}</Chip><Chip active={tab === 'scan'} onClick={() => setTab('scan')}>{c('scan')}</Chip></div>

        {tab === 'generate' && (
          <>
            <Panel>
              <div className="space-y-4">
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={c('textPh')} aria-label={c('textPh')}
                  className="w-full resize-none rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm outline-none focus:border-[var(--color-accent)]" />
                <label className={row}><span className="w-28 shrink-0">{c('size')}</span><input type="range" min={120} max={640} step={20} value={size} onChange={(e) => setSize(+e.target.value)} className="flex-1 accent-[var(--color-accent)]" /><span className="w-16 text-right">{size} px</span></label>
                <div className={row}><span className="w-28 shrink-0">{c('level')}</span><div className="flex gap-1.5">{(['L', 'M', 'Q', 'H'] as const).map((l) => <Chip key={l} active={level === l} onClick={() => setLevel(l)}>{l}</Chip>)}</div></div>
                <div className="flex gap-6">
                  <label className={row}><span>{c('fg')}</span><input type="color" value={fg} onChange={(e) => setFg(e.target.value)} className="h-8 w-12 cursor-pointer rounded border border-[var(--color-border)]" /></label>
                  <label className={row}><span>{c('bg')}</span><input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-8 w-12 cursor-pointer rounded border border-[var(--color-border)]" /></label>
                </div>
              </div>
            </Panel>
            <canvas ref={canvasRef} className="hidden" />
            {dataUrl ? (
              <div className="flex flex-col items-center gap-4">
                <img src={dataUrl} alt={c('generate')} width={200} height={200} className="rounded-xl border border-[var(--color-border)] bg-white p-2" />
                <div className="flex gap-2"><Button variant="outline" onClick={downloadPng}><Download className="size-4" />PNG</Button><Button variant="outline" onClick={() => void downloadSvg()}><Download className="size-4" />SVG</Button></div>
              </div>
            ) : <p className="text-center text-sm text-[var(--color-text-tertiary)]">{c('empty')}</p>}
          </>
        )}

        {tab === 'scan' && (
          <>
            <DropZone accept="image/*" re={/\.(jpe?g|png|webp|bmp|gif)$/i} onFiles={(f) => f[0] && void scan(f[0])} label={c('drop')} hint={c('dropHint')} />
            {scanBusy && <p className="flex items-center gap-2 text-sm text-[var(--color-text-tertiary)]"><Loader2 className="size-4 animate-spin" />{c('scanning')}</p>}
            {scanMsg && <p className="text-sm text-red-500">{scanMsg}</p>}
            {scanned && (
              <Panel title={c('decoded')}>
                <p className="break-all rounded-lg bg-[var(--color-surface-sunken)] p-3 font-mono text-sm">{scanned}</p>
                <div className="mt-3 flex gap-2">
                  <Button variant="outline" onClick={() => void navigator.clipboard.writeText(scanned)}><Copy className="size-4" />{c('copy')}</Button>
                  {isUrl && <Button variant="outline" asChild><a href={scanned} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" />{c('openLink')}</a></Button>}
                </div>
              </Panel>
            )}
          </>
        )}
      </div>
    </PlannedTool>
  )
}
