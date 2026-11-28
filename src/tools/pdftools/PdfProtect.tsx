import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Loader2, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, fmtSize, saveBlob } from '../shared/util'
import { DropZone, Panel } from './ui'

const randomPw = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24)

export default function PdfProtectPage() {
  const { t } = useTranslation()
  const c = (k: string) => (t as unknown as (k: string) => string)(`pdftools.protect.${k}`)
  const [file, setFile] = useState<File | null>(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [print, setPrint] = useState(true)
  const [copy, setCopy] = useState(true)
  const [edit, setEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async () => {
    setBusy(true); setMsg(null)
    try {
      const { PDFDocument } = await import('pdf-lib-plus-encrypt')
      const doc = await PDFDocument.load(await file!.arrayBuffer())
      doc.encrypt({
        userPassword: pw,
        ownerPassword: randomPw(), // the owner key is random: permissions cannot be lifted without it
        permissions: { printing: print ? 'highResolution' : false, copying: copy, modifying: edit, annotating: edit, fillingForms: edit, contentAccessibility: true, documentAssembly: edit },
      })
      saveBlob(new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' }), `${baseName(file!.name)}-protected.pdf`)
      setMsg({ ok: true, text: c('done') })
    } catch (e) {
      console.error(e)
      setMsg({ ok: false, text: /encrypt/i.test(String((e as Error).message)) ? c('alreadyEncrypted') : c('error') })
    } finally { setBusy(false) }
  }
  const valid = !!file && pw.length >= 4 && pw === pw2
  const field = 'h-10 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm outline-none focus:border-[var(--color-accent)]'

  return (
    <PlannedTool toolId="pdf-protect" formats={['PDF']} features={[]} hideDrop live>
      <div className="mt-8 space-y-5">
        {!file ? <DropZone accept=".pdf" re={/\.pdf$/i} onFiles={(f) => { setFile(f[0]!); setMsg(null) }} label={c('drop')} hint="PDF" /> : (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] px-4 py-3 text-sm">
            <Lock className="size-4 text-[var(--color-text-tertiary)]" /><span className="min-w-0 flex-1 truncate font-medium">{file.name}</span><span className="text-xs text-[var(--color-text-tertiary)]">{fmtSize(file.size)}</span>
            <button type="button" className="text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]" onClick={() => { setFile(null); setMsg(null) }}>{c('change')}</button>
          </div>
        )}
        <Panel title={c('password')}>
          <div className="space-y-3">
            <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={c('pw')} aria-label={c('pw')} className={field} />
            <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder={c('pw2')} aria-label={c('pw2')} className={field} />
            {pw && pw.length < 4 && <p className="text-xs text-[var(--color-text-tertiary)]">{c('tooShort')}</p>}
            {pw2 && pw !== pw2 && <p className="text-xs text-red-500">{c('mismatch')}</p>}
          </div>
        </Panel>
        <Panel title={c('permissions')}>
          <div className="space-y-2 text-sm text-[var(--color-text-secondary)]">
            {([[print, setPrint, 'allowPrint'], [copy, setCopy, 'allowCopy'], [edit, setEdit, 'allowEdit']] as const).map(([v, set, k]) => (
              <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} className="accent-[var(--color-accent)]" />{c(k)}</label>
            ))}
          </div>
          <p className="mt-3 text-xs text-[var(--color-text-tertiary)]">{c('note')}</p>
        </Panel>
        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>}
        <Button className="h-10 w-full" disabled={!valid || busy} onClick={() => void run()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{c('run')}</Button>
      </div>
    </PlannedTool>
  )
}
