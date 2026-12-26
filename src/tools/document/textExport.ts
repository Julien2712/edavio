import { isBlock, parseBody } from './html'

// ── Markdown ─────────────────────────────────────────────────────────────────

const collapse = (s: string) => s.replace(/[ \t\r\n]+/g, ' ')
/** **bold** needs its markers against the words: "a ** b**" is not bold. */
const wrap = (s: string, mark: string) => { const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/)!; return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : s }

function inlineMd(node: Node): string {
  if (node.nodeType === 3) return collapse(node.textContent ?? '').replace(/([\\`*[\]])/g, '\\$1')
  if (node.nodeType !== 1) return ''
  const el = node as HTMLElement
  const kids = () => [...el.childNodes].map(inlineMd).join('')
  switch (el.tagName) {
    case 'BR': return '  \n'
    case 'STRONG': case 'B': return wrap(kids(), '**')
    case 'EM': case 'I': return wrap(kids(), '*')
    case 'S': case 'STRIKE': case 'DEL': return wrap(kids(), '~~')
    case 'CODE': return `\`${el.textContent ?? ''}\``
    case 'IMG': return `![${el.getAttribute('alt') ?? ''}](${el.getAttribute('src') ?? ''})`
    case 'A': return `[${kids()}](${el.getAttribute('href') ?? ''})`
    default: {
      let s = kids()
      if (el.style.fontWeight === 'bold' || Number(el.style.fontWeight) >= 600) s = wrap(s, '**')
      if (el.style.fontStyle === 'italic') s = wrap(s, '*')
      return s
    }
  }
}

const indent = (s: string, by: string) => s.split('\n').map((l, i) => (i && l ? by + l : l)).join('\n')

/** Blocks of an element, each without surrounding blank lines. */
function blocksMd(parent: Node): string[] {
  const out: string[] = []
  let run = ''
  const flush = () => { const s = run.replace(/^[ \t]+/gm, '').trim(); if (s) out.push(s); run = '' }
  for (const n of parent.childNodes) {
    if (!isBlock(n)) { run += inlineMd(n); continue }
    flush()
    const tag = n.tagName
    if (/^H[1-6]$/.test(tag)) out.push(`${'#'.repeat(+tag[1]!)} ${inlineAll(n)}`)
    else if (tag === 'HR') out.push('---')
    else if (tag === 'PRE') out.push(`\`\`\`\n${n.textContent ?? ''}\n\`\`\``)
    else if (tag === 'BLOCKQUOTE') out.push(blocksMd(n).join('\n\n').split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n'))
    else if (tag === 'UL' || tag === 'OL') {
      let i = Number(n.getAttribute('start')) || 1
      const items: string[] = []
      for (const li of n.children) {
        const mark = tag === 'UL' ? '- ' : `${i++}. `
        // a list directly inside a list (what browsers produce when indenting) continues the previous item
        if (li.tagName !== 'LI') { items.push(' '.repeat(mark.length) + indent(blocksMd(wrapNode(li)).join('\n'), ' '.repeat(mark.length))); continue }
        items.push(mark + indent(blocksMd(li).join('\n'), ' '.repeat(mark.length)))
      }
      out.push(items.join('\n'))
    } else if (tag === 'TABLE') {
      const rows = [...n.querySelectorAll('tr')].map((tr) => [...tr.children].flatMap((c) => [blocksMd(c).join('<br>').replace(/ *\n/g, '<br>').replace(/\|/g, '\\|'), ...Array<string>(Math.max(0, (Number(c.getAttribute('colspan')) || 1) - 1)).fill('')]))
      const cols = Math.max(0, ...rows.map((r) => r.length))
      if (!cols) continue
      const line = (r: string[]) => `| ${Array.from({ length: cols }, (_, k) => r[k] ?? '').join(' | ')} |`
      out.push([line(rows[0]!), `|${' --- |'.repeat(cols)}`, ...rows.slice(1).map(line)].join('\n'))
    } else out.push(...blocksMd(n))
  }
  flush()
  return out
}
const inlineAll = (el: Element) => [...el.childNodes].map(inlineMd).join('').replace(/ *\n/g, ' ').trim()
function wrapNode(el: Element): Element { const d = el.ownerDocument.createElement('div'); d.append(el.cloneNode(true)); return d }

export const htmlToMarkdown = (html: string) => blocksMd(parseBody(html)).join('\n\n') + '\n'

// ── plain text ───────────────────────────────────────────────────────────────

function inlineTxt(node: Node): string {
  if (node.nodeType === 3) return collapse(node.textContent ?? '')
  if (node.nodeType !== 1) return ''
  return (node as Element).tagName === 'BR' ? '\n' : [...node.childNodes].map(inlineTxt).join('')
}

function linesTxt(parent: Node, pad = ''): string[] {
  const out: string[] = []
  let run = ''
  const flush = () => { const s = run.replace(/^ | $/gm, '').trimEnd(); if (s.trim()) out.push(...s.split('\n').map((l) => pad + l)); run = '' }
  for (const n of parent.childNodes) {
    if (!isBlock(n)) { run += inlineTxt(n); continue }
    flush()
    const tag = n.tagName
    if (tag === 'UL' || tag === 'OL') {
      let i = Number(n.getAttribute('start')) || 1
      for (const li of n.children) {
        if (li.tagName !== 'LI') { out.push(...linesTxt(wrapNode(li), pad + '  ')); continue }
        const mark = tag === 'UL' ? '- ' : `${i++}. `
        const l = linesTxt(li, pad + ' '.repeat(mark.length))
        out.push(pad + mark + (l[0] ?? '').trimStart(), ...l.slice(1))
      }
    } else if (tag === 'TABLE') for (const tr of n.querySelectorAll('tr')) out.push(pad + [...tr.children].map((c) => linesTxt(c).join(' ')).join('\t'))
    else if (tag === 'PRE') out.push(...(n.textContent ?? '').split('\n').map((l) => pad + l))
    else if (tag === 'HR') out.push(pad + '----------')
    else { const l = linesTxt(n, pad); out.push(...(l.length ? l : [''])) }
  }
  flush()
  return out
}

export const htmlToText = (html: string) => linesTxt(parseBody(html)).join('\r\n') + '\r\n'
