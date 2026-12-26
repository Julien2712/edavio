import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlannedTool } from '../planned/PlannedTool'
import { readText } from '../shared/text'
import { baseName, saveBlob, zipFiles } from '../shared/util'
import { DropZone, FileList, Panel } from '../pdftools/ui'

const RE = /\.(txt|md|markdown|json|csv|tsv|xml|html?|log|ya?ml|ini|cfg|conf|js|ts|css|py|sql|srt)$/i

interface Result { name: string; count: number; blob: Blob }

export default function FindReplacePage() {
  const { t } = useTranslation()
  const c = (k: string, o?: Record<string, string | number>) => (t as unknown as (k: string, o?: Record<string, string | number>) => string)(`document.findReplace.${k}`, o)
  const [files, setFiles] = useState<File[]>([])
  const [find, setFind] = useState('')
  const [replace, setReplace] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [useRegex, setUseRegex] = useState(false)
  const [results, setResults] = useState<Result[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  const buildRe = (): RegExp | null => {
    if (!find) return null
    try {
      let pattern = useRegex ? find : escapeRe(find)
      // \b only knows ASCII letters: "été" would never be a whole word
      if (wholeWord) pattern = `(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`
      return new RegExp(pattern, (caseSensitive ? 'g' : 'gi') + (wholeWord ? 'u' : ''))
    } catch { return null }
  }

  const run = async (preview: boolean) => {
    const re = buildRe()
    if (!re) { if (find) setMsg({ ok: false, text: c('badRegex') }); return }
    if (!files.length) return
    setBusy(true); setMsg(null)
    try {
      const outs: Result[] = []
      for (const f of files) {
        const text = await readText(f)
        const count = [...text.matchAll(re)].length
        // $1, $2… only mean something in a regular expression
        const next = useRegex ? text.replace(re, replace) : text.replace(re, () => replace)
        outs.push({ name: f.name, count, blob: new Blob([next], { type: f.type || 'text/plain' }) })
      }
      setResults(outs)
      if (preview) {
        setMsg({ ok: true, text: c('previewDone', { n: outs.reduce((s, o) => s + o.count, 0) }) })
        return
      }
      const changed = outs.filter((o) => o.count > 0)
      if (!changed.length) { setMsg({ ok: false, text: c('noMatch') }); return }
      if (changed.length === 1) saveBlob(changed[0]!.blob, `${baseName(changed[0]!.name)}-edited${changed[0]!.name.slice(baseName(changed[0]!.name).length)}`)
      else saveBlob(await zipFiles(changed.map((o) => ({ name: `${baseName(o.name)}-edited${o.name.slice(baseName(o.name).length)}`, blob: o.blob }))), 'files-edited.zip')
      setMsg({ ok: true, text: c('done', { n: changed.length }) })
    } catch (e) { console.error(e); setMsg({ ok: false, text: c('error') }) } finally { setBusy(false) }
  }

  const field = 'h-10 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm outline-none focus:border-[var(--color-accent)]'
  const totalMatches = results?.reduce((s, o) => s + o.count, 0) ?? 0

  return (
    <PlannedTool toolId="find-replace" formats={['TXT', 'MD', 'HTML', 'CSV', 'JSON', 'XML', 'SRT']} features={[]} hideDrop live>
      <div className="mt-8 space-y-5">
        {files.length > 0 && <FileList files={files} onRemove={(i) => { setFiles((l) => l.filter((_, j) => j !== i)); setResults(null) }} disabled={busy} />}
        <DropZone accept=".txt,.md,.markdown,.json,.csv,.tsv,.xml,.html,.htm,.log,.yml,.yaml,.ini,.cfg,.conf,.js,.ts,.css,.py,.sql,.srt" re={RE} multiple compact={files.length > 0}
          onFiles={(f) => { setFiles((l) => [...l, ...f]); setResults(null); setMsg(null) }} label={c('drop')} hint={c('hint')} />

        {files.length > 0 && (
          <Panel title={c('replaceTitle')}>
            <div className="space-y-3">
              <input value={find} onChange={(e) => { setFind(e.target.value); setResults(null) }} placeholder={c('findPh')} aria-label={c('findPh')} className={field} />
              <input value={replace} onChange={(e) => { setReplace(e.target.value); setResults(null) }} placeholder={c('replacePh')} aria-label={c('replacePh')} className={field} />
              <div className="flex flex-wrap gap-4 text-sm text-[var(--color-text-secondary)]">
                <label className="flex items-center gap-2"><input type="checkbox" checked={caseSensitive} onChange={(e) => { setCaseSensitive(e.target.checked); setResults(null) }} className="accent-[var(--color-accent)]" />{c('caseSensitive')}</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={wholeWord} onChange={(e) => { setWholeWord(e.target.checked); setResults(null) }} className="accent-[var(--color-accent)]" />{c('wholeWord')}</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={useRegex} onChange={(e) => { setUseRegex(e.target.checked); setResults(null) }} className="accent-[var(--color-accent)]" />{c('useRegex')}</label>
              </div>
              <Button variant="outline" className="h-9 w-full" disabled={!find || busy} onClick={() => void run(true)}>{busy ? <Loader2 className="size-4 animate-spin" /> : null}{c('preview')}</Button>
            </div>
          </Panel>
        )}

        {results && (
          <Panel title={c('results', { n: totalMatches })}>
            <ul className="divide-y divide-[var(--color-border)] text-sm">
              {results.map((r) => (
                <li key={r.name} className="flex items-center justify-between py-1.5">
                  <span className="truncate">{r.name}</span>
                  <span className={r.count ? 'font-medium text-[var(--color-accent)]' : 'text-[var(--color-text-tertiary)]'}>{c('matchCount', { n: r.count })}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>}
        {files.length > 0 && (
          <Button className="h-10 w-full" disabled={!find || busy} onClick={() => void run(false)}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{c('run')}
          </Button>
        )}
      </div>
    </PlannedTool>
  )
}
