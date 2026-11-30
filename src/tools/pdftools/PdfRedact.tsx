import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PDFDocument, rgb } from 'pdf-lib'
import { Download, Loader2, Search, SquareCheck, SquareX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, loadPdfJs, saveBlob } from '../shared/util'
import { stripSuppressedTextFromPdf, type TextSuppression } from '../pdf/pdfTextRemover'
import { DropZone, FileList, Panel } from './ui'

interface Match extends TextSuppression { text: string; page: number }

export default function PdfRedactPage() {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, string | number>) => (t as unknown as (k: string, o?: Record<string, string | number>) => string)(`pdftools.redact.${k}`, o)
  const [file, setFile] = useState<File | null>(null)
  const [query, setQuery] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const search = async () => {
    if (!file || !query.trim()) return
    setBusy(true); setMsg(null); setMatches(null)
    try {
      const terms = query.split(',').map((s) => s.trim()).filter(Boolean)
      const pdfjs = await loadPdfJs()
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
      const out: Match[] = []
      for (let i = 0; i < doc.numPages; i++) {
        const page = await doc.getPage(i + 1)
        const tc = await page.getTextContent()
        tc.items.forEach((raw, idx) => {
          if (!('str' in raw) || !raw.str.trim()) return
          const hay = caseSensitive ? raw.str : raw.str.toLowerCase()
          if (!terms.some((term) => hay.includes(caseSensitive ? term : term.toLowerCase()))) return
          const pdfFontSize = Math.max(6, Math.hypot(raw.transform[2], raw.transform[3]))
          out.push({
            kind: 'text', id: `${i}-${idx}`, originalPageIndex: i, text: raw.str, page: i,
            pdfX: raw.transform[4], pdfMaxX: raw.transform[4] + raw.width, pdfY: raw.transform[5], pdfFontSize,
          })
        })
      }
      setMatches(out)
      setChecked(new Set(out.map((m) => m.id)))
      if (!out.length) setMsg({ ok: false, text: c('noMatch') })
    } catch (e) {
      console.error(e)
      setMsg({ ok: false, text: c('error') })
    } finally { setBusy(false) }
  }

  const apply = async () => {
    if (!file || !matches) return
    setBusy(true); setMsg(null)
    try {
      const chosen = matches.filter((m) => checked.has(m.id))
      if (!chosen.length) return
      const pdfDoc = await PDFDocument.load(await file.arrayBuffer())
      const pages = pdfDoc.getPages()
      for (const m of chosen) {
        const page = pages[m.page]
        if (!page) continue
        page.drawRectangle({ x: m.pdfX - 1, y: m.pdfY - m.pdfFontSize * 0.28, width: m.pdfMaxX - m.pdfX + 2, height: m.pdfFontSize * 1.18, color: rgb(0, 0, 0) })
      }
      const drawnBytes = await pdfDoc.save()
      const { bytes } = await stripSuppressedTextFromPdf(drawnBytes, chosen)
      saveBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), `${baseName(file.name)}-redacted.pdf`)
      setMsg({ ok: true, text: c('done', { n: chosen.length }) })
    } catch (e) {
      console.error(e)
      setMsg({ ok: false, text: c('error') })
    } finally { setBusy(false) }
  }

  const toggle = (id: string) => setChecked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const field = 'h-10 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm outline-none focus:border-[var(--color-accent)]'

  return (
    <PlannedTool toolId="pdf-redact" formats={['PDF']} features={[]} hideDrop live>
      <div className="mt-8 space-y-5">
        {file && <FileList files={[file]} onRemove={() => { setFile(null); setMatches(null) }} disabled={busy} />}
        {!file && <DropZone accept=".pdf" re={/\.pdf$/i} onFiles={(f) => { setFile(f[0] ?? null); setMatches(null); setMsg(null) }} label={c('drop')} hint="PDF" />}

        {file && (
          <Panel title={c('search')}>
            <div className="space-y-3">
              <div className="flex gap-2">
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={c('queryPh')} aria-label={c('queryPh')} className={field} onKeyDown={(e) => e.key === 'Enter' && void search()} />
                <Button variant="outline" disabled={!query.trim() || busy} onClick={() => void search()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}{c('find')}</Button>
              </div>
              <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]"><input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} className="accent-[var(--color-accent)]" />{c('caseSensitive')}</label>
              <p className="text-xs text-[var(--color-text-tertiary)]">{c('hint')}</p>
            </div>
          </Panel>
        )}

        {matches && matches.length > 0 && (
          <Panel title={c('results', { n: matches.length })}>
            <div className="mb-2 flex gap-3 text-xs">
              <button type="button" className="text-[var(--color-accent)] hover:underline" onClick={() => setChecked(new Set(matches.map((m) => m.id)))}>{c('selectAll')}</button>
              <button type="button" className="text-[var(--color-text-secondary)] hover:underline" onClick={() => setChecked(new Set())}>{c('selectNone')}</button>
            </div>
            <ul className="max-h-80 divide-y divide-[var(--color-border)] overflow-y-auto rounded-lg border border-[var(--color-border)]">
              {matches.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => toggle(m.id)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-[var(--color-surface-raised)]">
                    {checked.has(m.id) ? <SquareCheck className="size-4 shrink-0 text-[var(--color-accent)]" aria-hidden /> : <SquareX className="size-4 shrink-0 text-[var(--color-text-tertiary)]" aria-hidden />}
                    <span className="min-w-0 flex-1 truncate font-mono">{m.text}</span>
                    <span className="shrink-0 text-xs text-[var(--color-text-tertiary)]">{c('page', { n: m.page + 1 })}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>}
        {matches && matches.length > 0 && (
          <Button className="h-10 w-full" disabled={checked.size === 0 || busy} onClick={() => void apply()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{c('run', { n: checked.size })}
          </Button>
        )}
      </div>
    </PlannedTool>
  )
}
