import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PDFCheckBox, PDFDocument, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField } from 'pdf-lib'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, saveBlob } from '../shared/util'
import { DropZone, FileList, Panel } from './ui'

type FieldKind = 'text' | 'checkbox' | 'radio' | 'dropdown' | 'list'
interface FieldInfo { name: string; kind: FieldKind; options?: string[] }

function describe(doc: PDFDocument): FieldInfo[] {
  const out: FieldInfo[] = []
  for (const f of doc.getForm().getFields()) {
    if (f instanceof PDFTextField) out.push({ name: f.getName(), kind: 'text' })
    else if (f instanceof PDFCheckBox) out.push({ name: f.getName(), kind: 'checkbox' })
    else if (f instanceof PDFRadioGroup) out.push({ name: f.getName(), kind: 'radio', options: f.getOptions() })
    else if (f instanceof PDFDropdown) out.push({ name: f.getName(), kind: 'dropdown', options: f.getOptions() })
    else if (f instanceof PDFOptionList) out.push({ name: f.getName(), kind: 'list', options: f.getOptions() })
    // buttons and signature fields cannot be filled here
  }
  return out
}

export default function PdfFormPage() {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, string | number>) => (t as unknown as (k: string, o?: Record<string, string | number>) => string)(`pdftools.form.${k}`, o)
  const [file, setFile] = useState<File | null>(null)
  const [fields, setFields] = useState<FieldInfo[] | null>(null)
  const [values, setValues] = useState<Record<string, string | boolean>>({})
  const [flatten, setFlatten] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const open = async (f: File) => {
    setFile(f); setFields(null); setMsg(null); setBusy(true)
    try {
      const doc = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true })
      const list = describe(doc)
      setFields(list)
      if (!list.length) setMsg({ ok: false, text: c('noFields') })
    } catch (e) { console.error(e); setMsg({ ok: false, text: c('error') }) } finally { setBusy(false) }
  }

  const run = async () => {
    if (!file || !fields) return
    setBusy(true); setMsg(null)
    try {
      const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true })
      const form = doc.getForm()
      for (const info of fields) {
        const v = values[info.name]
        try {
          if (info.kind === 'text') form.getTextField(info.name).setText(v ? String(v) : '')
          else if (info.kind === 'checkbox') { const cb = form.getCheckBox(info.name); v ? cb.check() : cb.uncheck() }
          else if (info.kind === 'radio' && v) form.getRadioGroup(info.name).select(String(v))
          else if (info.kind === 'dropdown' && v) form.getDropdown(info.name).select(String(v))
          else if (info.kind === 'list' && v) form.getOptionList(info.name).select(String(v))
        } catch { /* a field whose widget pdf-lib cannot render is skipped rather than failing the whole export */ }
      }
      if (flatten) form.flatten()
      saveBlob(new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' }), `${baseName(file.name)}-${flatten ? 'filled' : 'filled-editable'}.pdf`)
      setMsg({ ok: true, text: c('done') })
    } catch (e) { console.error(e); setMsg({ ok: false, text: c('error') }) } finally { setBusy(false) }
  }

  const field = 'h-10 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm outline-none focus:border-[var(--color-accent)]'
  return (
    <PlannedTool toolId="pdf-form" formats={['PDF']} features={[]} hideDrop live>
      <div className="mt-8 space-y-5">
        {file && <FileList files={[file]} onRemove={() => { setFile(null); setFields(null) }} disabled={busy} />}
        {!file && <DropZone accept=".pdf" re={/\.pdf$/i} onFiles={(f) => f[0] && void open(f[0])} label={c('drop')} hint="PDF" />}

        {fields && fields.length > 0 && (
          <Panel title={c('fields', { n: fields.length })}>
            <div className="space-y-3">
              {fields.map((f) => (
                <label key={f.name} className="flex items-center gap-3 text-sm">
                  <span className="w-40 shrink-0 truncate text-[var(--color-text-secondary)]" title={f.name}>{f.name}</span>
                  {f.kind === 'text' && <input className={field} value={String(values[f.name] ?? '')} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />}
                  {f.kind === 'checkbox' && <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={Boolean(values[f.name])} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.checked }))} />}
                  {(f.kind === 'radio' || f.kind === 'dropdown' || f.kind === 'list') && (
                    <select className={field} value={String(values[f.name] ?? '')} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}>
                      <option value="">{c('choose')}</option>
                      {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  )}
                </label>
              ))}
            </div>
          </Panel>
        )}

        {fields && fields.length > 0 && (
          <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
            <input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} className="accent-[var(--color-accent)]" />
            {c('flatten')}
          </label>
        )}

        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>}
        {fields && fields.length > 0 && (
          <Button className="h-10 w-full" disabled={busy} onClick={() => void run()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{c('run')}</Button>
        )}
      </div>
    </PlannedTool>
  )
}
