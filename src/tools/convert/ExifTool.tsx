import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import exifr from 'exifr'
import i18n from '@/core/i18n'
import { Loader2, MapPin, Shield } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, saveBlob } from '../shared/util'
import { DropZone, FileList, Panel } from '../pdftools/ui'

type Tags = Record<string, unknown>

const LABELS: Record<string, string> = {
  Make: 'make', Model: 'model', LensModel: 'lens', FNumber: 'aperture', ExposureTime: 'shutter',
  ISO: 'iso', FocalLength: 'focal', DateTimeOriginal: 'taken', Software: 'software',
  ImageWidth: 'width', ImageHeight: 'height', Orientation: 'orientation',
}
function show(key: string, v: unknown): string {
  if (v instanceof Date) return v.toLocaleString(i18n.resolvedLanguage)
  if (key === 'ExposureTime' && typeof v === 'number' && v > 0) return v < 1 ? `1/${Math.round(1 / v)} s` : `${v} s`
  if (key === 'FNumber') return `f/${String(v)}`
  if (key === 'FocalLength') return `${String(v)} mm`
  return String(typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)
}

export default function ExifToolPage() {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, string | number>) => (t as unknown as (k: string, o?: Record<string, string | number>) => string)(`convert.exif.${k}`, o)
  const [file, setFile] = useState<File | null>(null)
  const [tags, setTags] = useState<Tags | null>(null)
  const [gps, setGps] = useState<{ latitude: number; longitude: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const [preview, setPreview] = useState('')
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => { URL.revokeObjectURL(url); setPreview('') }
  }, [file])
  const isPng = !!file && /\.png$/i.test(file.name), isWebp = !!file && /\.webp$/i.test(file.name)

  const open = async (f: File) => {
    setFile(f); setTags(null); setGps(null); setMsg(null); setBusy(true)
    try {
      const parsed = (await exifr.parse(f, { tiff: true, exif: true, gps: true }).catch(() => null)) as Tags | null
      setTags(parsed && Object.keys(parsed).length ? parsed : {})
      const g = await exifr.gps(f).catch(() => null)
      if (g) setGps(g)
    } catch (e) { console.error(e); setMsg({ ok: false, text: c('error') }) } finally { setBusy(false) }
  }

  const strip = async () => {
    if (!file) return
    setBusy(true); setMsg(null)
    try {
      // re-encoding through canvas drops every metadata chunk (EXIF, GPS, XMP, ICC…)
      const bmp = await createImageBitmap(file)
      const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height
      const g = cv.getContext('2d')!
      if (!isPng && !isWebp) { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height) }
      g.drawImage(bmp, 0, 0)
      const blob = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg', 0.95))
      saveBlob(blob, `${baseName(file.name)}-no-metadata.${isPng ? 'png' : isWebp ? 'webp' : 'jpg'}`)
      setMsg({ ok: true, text: c('stripped') })
    } catch (e) { console.error(e); setMsg({ ok: false, text: c(/\.(heic|heif|tiff?)$/i.test(file.name) ? 'stripUnsupported' : 'error') }) } finally { setBusy(false) }
  }

  const entries = tags ? Object.entries(LABELS).flatMap(([k, label]) => tags[k] !== undefined ? [[c(`tag_${label}`), show(k, tags[k])] as const] : []) : []

  return (
    <PlannedTool toolId="exif-viewer" formats={['JPG', 'PNG', 'HEIC', 'TIFF', 'WebP']} features={[]} hideDrop live>
      <div className="mt-8 space-y-5">
        {file && <FileList files={[file]} onRemove={() => { setFile(null); setTags(null) }} disabled={busy} />}
        {!file && <DropZone accept="image/*" re={/\.(jpe?g|png|heic|heif|tiff?|webp)$/i} onFiles={(f) => f[0] && void open(f[0])} label={c('drop')} hint="JPG, PNG, HEIC, TIFF, WebP" />}

        {file && (
          <div className="overflow-hidden rounded-xl border border-[var(--color-border)]">
            <img src={preview || undefined} onError={(e) => { e.currentTarget.style.display = 'none' }} alt="" className="max-h-72 w-full object-contain bg-[var(--color-surface-sunken)]" />
          </div>
        )}

        {busy && !tags && <p className="flex items-center gap-2 text-sm text-[var(--color-text-tertiary)]"><Loader2 className="size-4 animate-spin" />{c('reading')}</p>}

        {tags && (
          <Panel title={c('metadata')}>
            {entries.length > 0 ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {entries.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-[var(--color-text-tertiary)]">{label}</dt>
                    <dd className="truncate font-medium text-[var(--color-text-primary)]">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : <p className="text-sm text-[var(--color-text-tertiary)]">{c('noMetadata')}</p>}
            {gps && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300">
                <MapPin className="size-4 shrink-0" aria-hidden />
                <span>{c('hasGps', { lat: gps.latitude.toFixed(5), lon: gps.longitude.toFixed(5) })}</span>
              </div>
            )}
          </Panel>
        )}

        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>}
        {tags && (
          <Button className="h-10 w-full" disabled={busy} onClick={() => void strip()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Shield className="size-4" />}{c('strip')}
          </Button>
        )}
      </div>
    </PlannedTool>
  )
}
