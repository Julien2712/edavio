import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, KeyRound, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, saveBlob, zipFiles } from '../shared/util'
import { decryptPdf, tryCommonPasswords } from '../shared/pdfCrypto'
import { DropZone, FileList, Panel } from './ui'

export default function PdfUnlockPage() {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, string | number>) => (t as unknown as (k: string, o?: Record<string, string | number>) => string)(`pdftools.unlock.${k}`, o)
  const [files, setFiles] = useState<File[]>([])
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [tryProgress, setTryProgress] = useState<{ i: number; total: number } | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async () => {
    setBusy(true); setMsg(null)
    try {
      const outs: { name: string; blob: Blob }[] = []
      for (const f of files) {
        const data = await decryptPdf(new Uint8Array(await f.arrayBuffer()), pw)
        outs.push({ name: `${baseName(f.name)}-unlocked.pdf`, blob: new Blob([data as BlobPart], { type: 'application/pdf' }) })
      }
      if (outs.length === 1) saveBlob(outs[0]!.blob, outs[0]!.name)
      else saveBlob(await zipFiles(outs), 'unlocked-pdfs.zip')
      setMsg({ ok: true, text: c('done') })
    } catch (e) {
      console.error(e)
      setMsg({ ok: false, text: /password/i.test(String((e as Error).message)) ? c('wrong') : c('error') })
    } finally { setBusy(false) }
  }

  // Forgotten password: try a short list of common/weak passwords, locally. Cannot break a real one.
  const runRecovery = async () => {
    if (!files[0]) return
    setBusy(true); setMsg(null); setTryProgress({ i: 0, total: 1 })
    try {
      const src = new Uint8Array(await files[0].arrayBuffer())
      const found = await tryCommonPasswords(src, pw ? [pw] : [], (i, total) => setTryProgress({ i, total }))
      if (!found) { setMsg({ ok: false, text: c('recoveryFailed') }); return }
      setPw(found.password)
      saveBlob(new Blob([found.bytes as BlobPart], { type: 'application/pdf' }), `${baseName(files[0].name)}-unlocked.pdf`)
      setMsg({ ok: true, text: c('recoveryFound', { pw: found.password }) })
    } catch (e) {
      console.error(e)
      setMsg({ ok: false, text: c('error') })
    } finally { setBusy(false); setTryProgress(null) }
  }

  const field = 'h-10 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm outline-none focus:border-[var(--color-accent)]'
  return (
    <PlannedTool toolId="pdf-unlock" formats={['PDF']} features={[]} hideDrop live>
      <div className="mt-8 space-y-5">
        {files.length > 0 && <FileList files={files} onRemove={(i) => setFiles((l) => l.filter((_, j) => j !== i))} disabled={busy} />}
        <DropZone accept=".pdf" re={/\.pdf$/i} multiple compact={files.length > 0} onFiles={(f) => { setFiles((l) => [...l, ...f]); setMsg(null) }} label={c('drop')} hint="PDF" />
        <Panel title={c('password')}>
          <input type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={c('pw')} aria-label={c('pw')} className={field} />
          <p className="mt-3 text-xs text-[var(--color-text-tertiary)]">{c('note')}</p>
        </Panel>
        <Panel title={c('recoveryTitle')}>
          <p className="text-xs text-[var(--color-text-secondary)]">{c('recoveryHint')}</p>
          <Button variant="outline" className="mt-3 h-9 w-full" disabled={!files.length || files.length > 1 || busy} onClick={() => void runRecovery()}>
            {busy && tryProgress ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
            {busy && tryProgress ? c('recoveryTrying', { i: tryProgress.i, total: tryProgress.total }) : c('recoveryRun')}
          </Button>
          {files.length > 1 && <p className="mt-2 text-xs text-[var(--color-text-tertiary)]">{c('recoveryOneFile')}</p>}
        </Panel>
        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>}
        <Button className="h-10 w-full" disabled={!files.length || busy} onClick={() => void run()}>{busy && !tryProgress ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{c('run')}</Button>
      </div>
    </PlannedTool>
  )
}
