import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, saveBlob, zipFiles } from '../shared/util'
import { DropZone, FileList, Panel } from './ui'
import wasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url'

interface Q { callMain: (a: string[]) => number; FS: { writeFile: (p: string, d: Uint8Array) => void; readFile: (p: string) => Uint8Array } }

/** Removes the password of PDFs whose password is known (qpdf compiled to WebAssembly, runs locally). */
async function decrypt(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const { default: createModule } = await import('@neslinesli93/qpdf-wasm')
  const logs: string[] = []
  // the shipped typings only cover a subset of the Emscripten module
  const qpdf = (await (createModule as unknown as (o: object) => Promise<Q>)({ locateFile: () => wasmUrl, noInitialRun: true, print: (s: string) => logs.push(s), printErr: (s: string) => logs.push(s) }))
  qpdf.FS.writeFile('/in.pdf', bytes)
  let code = 0
  try { code = qpdf.callMain([`--password=${password}`, '--decrypt', '/in.pdf', '/out.pdf']) } catch (e) { code = typeof e === 'number' ? e : 2 }
  if (code !== 0 && code !== 3) throw new Error(logs.join('\n') || 'qpdf failed') // 3 = warnings only
  return qpdf.FS.readFile('/out.pdf')
}

export default function PdfUnlockPage() {
  const { t } = useTranslation()
  const c = (k: string) => (t as unknown as (k: string) => string)(`pdftools.unlock.${k}`)
  const [files, setFiles] = useState<File[]>([])
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async () => {
    setBusy(true); setMsg(null)
    try {
      const outs: { name: string; blob: Blob }[] = []
      for (const f of files) {
        const data = await decrypt(new Uint8Array(await f.arrayBuffer()), pw)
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
        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>}
        <Button className="h-10 w-full" disabled={!files.length || busy} onClick={() => void run()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{c('run')}</Button>
      </div>
    </PlannedTool>
  )
}
