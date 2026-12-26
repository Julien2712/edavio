import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PDFCheckBox, PDFDocument, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField, StandardFonts } from 'pdf-lib'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, saveBlob } from '../shared/util'
import { editablePdfBytes, isPasswordError } from '../shared/pdfCrypto'
import { fontSource } from '../shared/pdfDraw'
import { DropZone, FileList, Panel } from './ui'

type FieldKind = 'text' | 'checkbox' | 'radio' | 'dropdown' | 'list'
interface FieldInfo { name: string; kind: FieldKind; options?: string[]; multiline?: boolean; locked?: boolean; value: string | boolean }

const safe = <T,>(f: () => T, d: T): T => { try { return f() } catch { return d } }

function describe(doc: PDFDocument): FieldInfo[] {
  const out: FieldInfo[] = []
  for (const f of doc.getForm().getFields()) {
    const base = { name: f.getName(), locked: safe(() => f.isReadOnly(), false) }
    if (f instanceof PDFTextField) out.push({ ...base, kind: 'text', multiline: safe(() => f.isMultiline(), false), value: safe(() => f.getText() ?? '', '') })
    else if (f instanceof PDFCheckBox) out.push({ ...base, kind: 'checkbox', value: safe(() => f.isChecked(), false) })
    else if (f instanceof PDFRadioGroup) out.push({ ...base, kind: 'radio', options: f.getOptions(), value: safe(() => f.getSelected() ?? '', '') })
    else if (f instanceof PDFDropdown) out.push({ ...base, kind: 'dropdown', options: f.getOptions(), value: safe(() => f.getSelected()[0] ?? '', '') })
    else if (f instanceof PDFOptionList) out.push({ ...base, kind: 'list', options: f.getOptions(), value: safe(() => f.getSelected()[0] ?? '', '') })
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
    setFile(f); setFields(null); setValues({}); setMsg(null); setBusy(true)
    try {
      const doc = await PDFDocument.load(await editablePdfBytes(new Uint8Array(await f.arrayBuffer())))
      const list = describe(doc)
      setValues(Object.fromEntries(list.map((x) => [x.name, x.value])))
      setFields(list)
      if (!list.length) setMsg({ ok: false, text: c('noFields') })
    } catch (e) { console.error(e); setMsg({ ok: false, text: isPasswordError(e) ? (t as unknown as (k: string) => string)('compressor.encrypted') : c('error') }) } finally { setBusy(false) }
  }

  const run = async () => {
    if (!file || !fields) return
    setBusy(true); setMsg(null)
    try {
      const doc = await PDFDocument.load(await editablePdfBytes(new Uint8Array(await file.arrayBuffer())))
      const form = doc.getForm()
      const pickFont = fontSource(doc)
      const failed: string[] = []
      for (const info of fields) {
        const v = values[info.name]
        if (v === info.value) continue // untouched fields keep exactly what they had
        try {
          if (info.kind === 'text') {
            const tf = form.getTextField(info.name)
            const max = tf.getMaxLength()
            const typed = max === undefined ? String(v ?? '') : String(v ?? '').slice(0, max)
            const { font, text } = await pickFont(typed, StandardFonts.Helvetica)
            tf.setText(text)
            tf.updateAppearances(font)
          }
          else if (info.kind === 'checkbox') { const cb = form.getCheckBox(info.name); v ? cb.check() : cb.uncheck() }
          else if (info.kind === 'radio') { const g = form.getRadioGroup(info.name); if (v) g.select(String(v)); else g.clear() }
          else if (info.kind === 'dropdown') { const g = form.getDropdown(info.name); if (v) g.select(String(v)); else g.clear() }
          else if (info.kind === 'list') { const g = form.getOptionList(info.name); if (v) g.select(String(v)); else g.clear() }
        } catch (e) { console.error(e); failed.push(info.name) } // one difficult field must not block the others
      }
      if (flatten) form.flatten()
      saveBlob(new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' }), `${baseName(file.name)}-${flatten ? 'filled' : 'filled-editable'}.pdf`)
      setMsg(failed.length ? { ok: false, text: c('partial', { names: failed.join(', ') }) } : { ok: true, text: c('done') })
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
                  {f.kind === 'text' && f.multiline && <textarea rows={3} disabled={f.locked} className={`${field} h-auto py-2`} value={String(values[f.name] ?? '')} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />}
                  {f.kind === 'text' && !f.multiline && <input disabled={f.locked} className={field} value={String(values[f.name] ?? '')} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />}
                  {f.kind === 'checkbox' && <input type="checkbox" disabled={f.locked} className="size-5 accent-[var(--color-accent)]" checked={Boolean(values[f.name])} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.checked }))} />}
                  {(f.kind === 'radio' || f.kind === 'dropdown' || f.kind === 'list') && (
                    <select disabled={f.locked} className={field} value={String(values[f.name] ?? '')} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}>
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
