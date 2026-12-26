import { escapeHtml } from './html'

const CP1252 = new TextDecoder('windows-1252')
/** Groups whose content is not text of the document. */
const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'footnote', 'generator', 'listtable', 'listoverridetable', 'rsidtbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'xmlnstbl', 'fldinst'])
const CHARS: Record<string, string> = { tab: '\t', emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', '~': '\u00a0', '_': '‑', '-': '', '{': '{', '}': '}', '\\': '\\' }

interface State { skip: boolean; b: boolean; i: boolean; ul: boolean; strike: boolean; uc: number }

/** RTF to simple HTML: paragraphs, alignment, bold/italic/underline/strike and accented characters. */
export function rtfToHtml(rtf: string): string {
  let st: State = { skip: false, b: false, i: false, ul: false, strike: false, uc: 1 }
  const stack: State[] = []
  const out: string[] = []
  let align = '', line = '', drop = 0
  const flush = () => { out.push(`<p${align ? ` style="text-align:${align}"` : ''}>${line || '<br>'}</p>`); line = '' }
  const text = (s: string) => {
    if (st.skip || !s) return
    let h = escapeHtml(s)
    if (st.b) h = `<strong>${h}</strong>`
    if (st.i) h = `<em>${h}</em>`
    if (st.ul) h = `<u>${h}</u>`
    if (st.strike) h = `<s>${h}</s>`
    line += h
  }
  const re = /\\'([0-9a-fA-F]{2})|\\([a-zA-Z]+)(-?\d+)? ?|\\([^a-zA-Z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/g
  let first = false // just after "{": a destination keyword may follow
  for (const m of rtf.matchAll(re)) {
    const [, hex, word, num, sym, brace, plain] = m
    if (brace === '{') { stack.push({ ...st }); first = true; continue }
    if (brace === '}') { st = stack.pop() ?? st; continue }
    const start = first
    first = false
    if (hex) { if (drop > 0) drop--; else text(CP1252.decode(new Uint8Array([parseInt(hex, 16)]))); continue }
    if (plain) { const s = plain.slice(drop); drop = Math.max(0, drop - plain.length); text(s); continue }
    if (sym) {
      if (sym === '*') { if (start) st.skip = true }
      else if (sym in CHARS) text(CHARS[sym]!)
      else if (sym === '\n' || sym === '\r') { if (!st.skip) flush() }
      continue
    }
    if (!word) continue
    const on = num !== '0'
    if (start && SKIP.has(word)) { st.skip = true; continue }
    if (st.skip) continue
    switch (word) {
      case 'par': case 'sect': case 'row': flush(); break
      case 'line': line += '<br>'; break
      case 'cell': text('\t'); break
      case 'pard': align = ''; break
      case 'qc': align = 'center'; break
      case 'qr': align = 'right'; break
      case 'qj': align = 'justify'; break
      case 'ql': align = ''; break
      case 'plain': st.b = st.i = st.ul = st.strike = false; break
      case 'b': st.b = on; break
      case 'i': st.i = on; break
      case 'ul': st.ul = on; break
      case 'ulnone': st.ul = false; break
      case 'strike': st.strike = on; break
      case 'uc': st.uc = Number(num ?? 1); break
      case 'u': { const n = Number(num ?? 0); text(String.fromCharCode(n < 0 ? n + 65536 : n)); drop = st.uc; break }
      default: if (word in CHARS) text(CHARS[word]!)
    }
  }
  if (line) flush()
  return out.join('') || '<p><br></p>'
}
