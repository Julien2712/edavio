import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BatchTool, type OutFile } from '../planned/BatchTool'
import { baseName, canvasBlob, decodeImage } from '../shared/util'
import { Chip } from '../pdftools/ui'

type Mode = 'fit' | 'crop'
const PRESETS = [
  { id: 'custom', w: 0, h: 0 },
  { id: 'square', w: 1080, h: 1080 },
  { id: 'story', w: 1080, h: 1920 },
  { id: 'landscape', w: 1920, h: 1080 },
  { id: 'avatar', w: 512, h: 512 },
  { id: 'thumb', w: 320, h: 320 },
] as const

function Slider({ label, value, min, max, step = 1, onChange, suffix = '' }: { label: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void; suffix?: string }) {
  return (
    <label className="flex items-center gap-3 text-sm text-[var(--color-text-secondary)]">
      <span className="w-32 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} className="flex-1 accent-[var(--color-accent)]" />
      <span className="w-16 text-right tabular-nums">{value}{suffix}</span>
    </label>
  )
}

export function ImageResizePage() {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, string | number>) => (t as unknown as (k: string, o?: Record<string, string | number>) => string)(`convert.resize.${k}`, o)
  const [preset, setPreset] = useState<(typeof PRESETS)[number]['id']>('square')
  const [w, setW] = useState(1080)
  const [h, setH] = useState(1080)
  const [mode, setMode] = useState<Mode>('crop')
  const [quality, setQuality] = useState(90)

  const applyPreset = (id: (typeof PRESETS)[number]['id']) => {
    setPreset(id)
    const p = PRESETS.find((x) => x.id === id)
    if (p && p.w) { setW(p.w); setH(p.h) }
  }

  return (
    <BatchTool toolId="image-resize" formats={['PNG', 'JPG', 'WEBP', 'BMP']} re={/\.(jpe?g|png|webp|bmp)$/i} hint={c('hint')}
      outputs={[{ id: 'png', label: 'PNG' }, { id: 'jpg', label: 'JPG' }, { id: 'webp', label: 'WebP' }]}
      options={() => (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => <Chip key={p.id} active={preset === p.id} onClick={() => applyPreset(p.id)}>{p.id === 'custom' ? c('custom') : `${c(`preset_${p.id}`)} (${p.w}×${p.h})`}</Chip>)}
          </div>
          <div className="flex gap-3">
            <label className="flex flex-1 items-center gap-2 text-sm text-[var(--color-text-secondary)]">{c('width')}<input type="number" min={1} max={8000} key={`w${preset}`} defaultValue={w} onChange={(e) => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 8000) { setPreset('custom'); setW(n) } }} onBlur={(e) => { e.target.value = String(w) }} className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2" /></label>
            <label className="flex flex-1 items-center gap-2 text-sm text-[var(--color-text-secondary)]">{c('height')}<input type="number" min={1} max={8000} key={`h${preset}`} defaultValue={h} onChange={(e) => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 8000) { setPreset('custom'); setH(n) } }} onBlur={(e) => { e.target.value = String(h) }} className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2" /></label>
          </div>
          <div className="flex gap-1.5">
            <Chip active={mode === 'crop'} onClick={() => setMode('crop')}>{c('modeCrop')}</Chip>
            <Chip active={mode === 'fit'} onClick={() => setMode('fit')}>{c('modeFit')}</Chip>
          </div>
          <Slider label={c('quality')} value={quality} min={40} max={100} step={5} onChange={setQuality} suffix="%" />
        </div>
      )}
      run={async (file, out) => {
        const bmp = await decodeImage(file)
        let cw = w, ch = h
        if (mode === 'fit') { const k = Math.min(w / bmp.width, h / bmp.height, 1); cw = Math.round(bmp.width * k); ch = Math.round(bmp.height * k) }
        const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch
        const g = cv.getContext('2d')!
        if (out === 'jpg') { g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch) }
        if (mode === 'crop') {
          const scale = Math.max(cw / bmp.width, ch / bmp.height)
          const sw = cw / scale, sh = ch / scale
          g.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, cw, ch)
        } else g.drawImage(bmp, 0, 0, cw, ch)
        const mime = out === 'png' ? 'image/png' : out === 'webp' ? 'image/webp' : 'image/jpeg'
        const blob = await canvasBlob(cv, mime, out === 'png' ? undefined : quality / 100)
        return [{ name: `${baseName(file.name)}-${cw}x${ch}.${out}`, blob }] as OutFile[]
      }}
    />
  )
}
