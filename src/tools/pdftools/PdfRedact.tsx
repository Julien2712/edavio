import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PDFDocument, PDFName, degrees, rgb } from 'pdf-lib'
import { Download, Loader2, Search, SquareCheck, SquareX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { baseName, loadPdfJs, saveBlob } from '../shared/util'
import { editablePdfBytes, isPasswordError } from '../shared/pdfCrypto'
import { pruneUnreachable, stripSuppressedTextFromPdf, type TextSuppression } from '../pdf/pdfTextRemover'
import { DropZone, FileList, Panel } from './ui'

type PdfDoc = Awaited<ReturnType<Awaited<ReturnType<typeof loadPdfJs>>['getDocument']>['promise']>

/** A run of text of the page, with its direction (radians) */
interface Run extends TextSuppression { angle: number }
interface Match { sure: boolean; id: string; page: number; text: string; runs: Run[] }

interface Hit { runs: Run[]; sure: boolean }

/**
 * Every occurrence of the terms on a page. A word is often cut into several runs, so the search is done on whole lines.
 * Spaces are ignored, because spaced-out letters read as "D u p o n t"; a match that only exists thanks to that
 * ("du pont") is reported with `sure: false`.
 */
async function findOnPage(doc: PdfDoc, index: number, terms: string[], caseSensitive: boolean): Promise<Hit[]> {
  const { items } = await (await doc.getPage(index + 1)).getTextContent()
  const fold = (s: string) => (caseSensitive ? s : [...s].map((ch) => (ch.toLowerCase().length === ch.length ? ch.toLowerCase() : ch)).join(''))
  let text = ''
  const owner: number[] = [] // run each character comes from, -1 for the spaces added here
  const runs = new Map<number, Run>()
  items.forEach((raw, i) => {
    if (!('str' in raw)) return
    for (let k = 0; k < raw.str.length; k++) owner.push(raw.str.trim() ? i : -1)
    text += raw.str
    if (raw.str.trim()) {
      const [, , c, d, x, y] = raw.transform as number[]
      runs.set(i, {
        kind: 'text', id: `${index}-${i}`, originalPageIndex: index, pdfX: x!, pdfMaxX: x! + raw.width, pdfY: y!,
        pdfFontSize: Math.max(1, Math.hypot(c!, d!)), angle: Math.atan2(raw.transform[1], raw.transform[0]),
      })
    }
    if (raw.hasEOL) { text += ' '; owner.push(-1) }
  })
  const folded = fold(text)
  const kept: number[] = [] // position in the text of each character that is not a space
  for (let i = 0; i < folded.length; i++) if (!/\s/.test(folded[i]!)) kept.push(i)
  const hay = kept.map((i) => folded[i]).join('')
  const out: Hit[] = []
  for (const term of terms) {
    const needle = fold(term).replace(/\s+/g, '')
    if (!needle) continue
    for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) {
      const from = kept[at]!, to = kept[at + needle.length - 1]! + 1
      const seen = folded.slice(from, to)
      const sure = seen.replace(/\s+/g, ' ') === fold(term).replace(/\s+/g, ' ') || /^\S(\s+\S)+$/.test(seen)
      const ids = new Set(owner.slice(from, to).filter((i) => i >= 0))
      out.push({ sure, runs: [...ids].map((i) => runs.get(i)!) })
    }
  }
  return out.filter((h) => h.runs.length)
}

/** Does a term also appear outside the pages' text: title, bookmarks, comments, form values? */
async function foundElsewhere(doc: PdfDoc, terms: string[]): Promise<boolean> {
  const parts: string[] = []
  const { info } = await doc.getMetadata().catch(() => ({ info: {} }))
  parts.push(JSON.stringify(info))
  parts.push(JSON.stringify((await doc.getOutline().catch(() => null)) ?? ''))
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    for (const a of await page.getAnnotations().catch(() => [])) parts.push(JSON.stringify([a.contentsObj?.str, a.fieldValue, a.url, a.titleObj?.str]))
  }
  const hay = parts.join('\n').toLowerCase()
  return terms.some((x) => hay.includes(x.toLowerCase()))
}

const splitTerms = (q: string) => q.split(',').map((s) => s.trim()).filter(Boolean)

export default function PdfRedactPage() {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, string | number>) => (t as unknown as (k: string, o?: Record<string, string | number>) => string)(`pdftools.redact.${k}`, o)
  const tt = (k: string) => (t as unknown as (k: string) => string)(k)
  const searched = useRef<{ terms: string[]; caseSensitive: boolean }>({ terms: [], caseSensitive: false })
  const [file, setFile] = useState<File | null>(null)
  const [query, setQuery] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const open = async (f: File) => {
    const pdfjs = await loadPdfJs()
    const bytes = await editablePdfBytes(new Uint8Array(await f.arrayBuffer()))
    return { bytes, doc: await pdfjs.getDocument({ data: bytes.slice() }).promise }
  }
  const fail = (e: unknown) => { console.error(e); setMsg({ ok: false, text: isPasswordError(e) ? tt('compressor.encrypted') : c('error') }) }

  const search = async () => {
    if (!file || !query.trim()) return
    setBusy(true); setMsg(null); setMatches(null)
    try {
      const terms = splitTerms(query)
      const { doc } = await open(file)
      const out: Match[] = []
      for (let i = 0; i < doc.numPages; i++) {
        const texts = new Map((await (await doc.getPage(i + 1)).getTextContent()).items.map((r, k) => [`${i}-${k}`, 'str' in r ? r.str : '']))
        const seen = new Set<string>()
        for (const { runs, sure } of await findOnPage(doc, i, terms, caseSensitive)) {
          const id = runs.map((r) => r.id).join('+')
          if (seen.has(id)) { const m = out.find((x) => x.id === id); if (m) m.sure ||= sure; continue }
          seen.add(id)
          out.push({ id, sure, page: i, runs, text: runs.map((r) => texts.get(r.id)).join('') })
        }
      }
      searched.current = { terms, caseSensitive }
      setMatches(out)
      setChecked(new Set(out.filter((m) => m.sure).map((m) => m.id)))
      if (!out.length) setMsg({ ok: false, text: c('noMatch') })
    } catch (e) { fail(e) } finally { setBusy(false) }
  }

  const apply = async () => {
    if (!file || !matches) return
    setBusy(true); setMsg(null)
    try {
      const { terms, caseSensitive: cs } = searched.current
      const chosen = matches.filter((m) => checked.has(m.id))
      if (!chosen.length) return
      const runs = [...new Map(chosen.flatMap((m) => m.runs).map((r) => [r.id, r])).values()]
      const { bytes: source, doc: before } = await open(file)
      const stripped = await stripSuppressedTextFromPdf(source, runs)
      const pdfDoc = await PDFDocument.load(stripped.bytes)
      const pages = pdfDoc.getPages()
      for (const r of runs) {
        // black bar following the direction of the text
        const ux = Math.cos(r.angle), uy = Math.sin(r.angle), drop = r.pdfFontSize * 0.28
        pages[r.originalPageIndex]?.drawRectangle({
          x: r.pdfX - ux + uy * drop, y: r.pdfY - uy - ux * drop, width: r.pdfMaxX - r.pdfX + 2, height: r.pdfFontSize * 1.18,
          rotate: degrees((r.angle * 180) / Math.PI), color: rgb(0, 0, 0),
        })
      }
      // the accessibility tree can hold a second copy of the text
      pdfDoc.catalog.delete(PDFName.of('StructTreeRoot'))
      pdfDoc.catalog.delete(PDFName.of('MarkInfo'))
      await pruneUnreachable(pdfDoc)
      const bytes = await pdfDoc.save()

      // Never hand over a file in which the text can still be read: open the result and search it again
      const pdfjs = await loadPdfJs()
      const after = await pdfjs.getDocument({ data: bytes.slice() }).promise
      const removed = new Set(runs.map((r) => r.id))
      let left = runs.some((r) => !stripped.matchedIds.has(r.id))
      for (const p of new Set(runs.map((r) => r.originalPageIndex))) {
        const expected = (await findOnPage(before, p, terms, cs)).filter((o) => !o.runs.some((r) => removed.has(r.id))).length
        if ((await findOnPage(after, p, terms, cs)).length > expected) left = true
      }
      if (left) { setMsg({ ok: false, text: c('notRemoved') }); return }
      const elsewhere = await foundElsewhere(after, terms)
      saveBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), `${baseName(file.name)}-redacted.pdf`)
      setMsg({ ok: !elsewhere, text: c('done', { n: chosen.length }) + (elsewhere ? ` ${c('elsewhere')}` : '') })
    } catch (e) { fail(e) } finally { setBusy(false) }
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
