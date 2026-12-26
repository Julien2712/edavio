import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, HeightRule, ImageRun, Packer, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, UnderlineType, WidthType, type IParagraphOptions, type ParagraphChild,
} from 'docx'
import { isBlock, parseBody } from './html'

function cssColorToHex(color: string | null | undefined): string | undefined {
  const c = color?.trim()
  if (!c) return undefined
  if (/^#[0-9a-f]{3}$/i.test(c)) return [...c.slice(1)].map((x) => x + x).join('').toUpperCase()
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.slice(1).toUpperCase()
  const m = c.match(/^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,/\s]+([\d.]+))?/i)
  if (!m || m[4] === '0') return undefined
  return [m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase()
}

function alignmentOf(el: HTMLElement): IParagraphOptions['alignment'] {
  switch ((el.style.textAlign || el.getAttribute('align') || '').toLowerCase()) {
    case 'center': return AlignmentType.CENTER
    case 'right': case 'end': return AlignmentType.RIGHT
    case 'justify': return AlignmentType.JUSTIFIED
    case 'left': case 'start': return AlignmentType.LEFT
    default: return undefined
  }
}

// ── images ───────────────────────────────────────────────────────────────────

interface Img { bytes: Uint8Array; type: 'png' | 'jpg' | 'gif'; w: number; h: number }

/** Decodes every embedded image up front: Word needs their real size, and does not read WebP. */
async function loadImages(root: HTMLElement): Promise<Map<string, Img>> {
  const out = new Map<string, Img>()
  for (const el of root.querySelectorAll('img')) {
    const src = el.getAttribute('src') ?? ''
    if (!src.startsWith('data:image/') || out.has(src)) continue
    try {
      const im = new Image()
      im.src = src
      await im.decode()
      const w = im.naturalWidth || 300, h = im.naturalHeight || 150
      const type = src.match(/^data:image\/(png|jpe?g|gif);base64,/i)?.[1]?.toLowerCase()
      let data = src
      if (!type) {
        const c = document.createElement('canvas')
        c.width = w; c.height = h
        c.getContext('2d')!.drawImage(im, 0, 0, w, h)
        data = c.toDataURL('image/png')
      }
      out.set(src, { bytes: Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), (ch) => ch.charCodeAt(0)), type: !type || type === 'png' ? 'png' : type === 'gif' ? 'gif' : 'jpg', w, h })
    } catch { /* unreadable image: left out */ }
  }
  return out
}

// ── text ─────────────────────────────────────────────────────────────────────

interface Style { bold?: boolean; italics?: boolean; underline?: boolean; strike?: boolean; color?: string; back?: string; size?: number; font?: string; sup?: boolean; sub?: boolean; link?: boolean; pre?: boolean }
/** <font size="1…7"> in half-points. */
const FONT_SIZES = [0, 15, 20, 24, 27, 36, 48, 72]

class Exporter {
  private lists = 0
  private images: Map<string, Img>
  constructor(images: Map<string, Img>) { this.images = images }

  private styleOf(el: HTMLElement, from: Style): Style {
    const s = { ...from }
    const css = el.style
    switch (el.tagName) {
      case 'B': case 'STRONG': s.bold = true; break
      case 'I': case 'EM': s.italics = true; break
      case 'U': s.underline = true; break
      case 'S': case 'STRIKE': case 'DEL': s.strike = true; break
      case 'CODE': case 'KBD': case 'SAMP': s.font = 'Courier New'; break
      case 'SUP': s.sup = true; break
      case 'SUB': s.sub = true; break
      case 'MARK': s.back = 'FEF08A'; break
      case 'FONT':
        s.color = cssColorToHex(el.getAttribute('color')) ?? s.color
        s.size = FONT_SIZES[Number(el.getAttribute('size'))] || s.size
        s.font = el.getAttribute('face')?.split(',')[0]!.replace(/['"]/g, '').trim() || s.font
        break
    }
    if (css.fontWeight) s.bold = css.fontWeight === 'bold' || Number(css.fontWeight) >= 600
    if (css.fontStyle) s.italics = css.fontStyle === 'italic'
    if (css.textDecoration.includes('underline')) s.underline = true
    if (css.textDecoration.includes('line-through')) s.strike = true
    s.color = cssColorToHex(css.color) ?? s.color
    if (css.backgroundColor) s.back = cssColorToHex(css.backgroundColor)
    if (css.fontFamily) s.font = css.fontFamily.split(',')[0]!.replace(/['"]/g, '').trim() || s.font
    const size = parseFloat(css.fontSize)
    if (size > 0) s.size = Math.round(size * (css.fontSize.endsWith('pt') ? 2 : /r?em$/.test(css.fontSize) ? 24 : 1.5))
    return s
  }

  private text(text: string, s: Style): TextRun {
    return new TextRun({
      text, bold: s.bold, italics: s.italics, strike: s.strike, size: s.size, font: s.font, superScript: s.sup, subScript: s.sub,
      underline: s.underline || s.link ? { type: UnderlineType.SINGLE } : undefined,
      color: s.color ?? (s.link ? '2563EB' : undefined),
      shading: s.back ? { type: ShadingType.CLEAR, color: 'auto', fill: s.back } : undefined,
    })
  }

  private inline(node: Node, st: Style): ParagraphChild[] {
    if (node.nodeType === 3) {
      const raw = node.textContent ?? ''
      if (!st.pre) { const t = raw.replace(/[ \t\r\n]+/g, ' '); return t ? [this.text(t, st)] : [] }
      return raw.split('\n').flatMap((l, i) => [...(i ? [new TextRun({ break: 1 })] : []), ...(l ? [this.text(l, st)] : [])])
    }
    if (node.nodeType !== 1) return []
    const el = node as HTMLElement
    if (el.tagName === 'BR') return [new TextRun({ break: 1 })]
    if (el.tagName === 'IMG') {
      const img = this.images.get(el.getAttribute('src') ?? '')
      if (!img) return []
      const px = (v: string) => (/%$/.test(v) ? (parseFloat(v) / 100) * 600 : parseFloat(v))
      const askedW = px(el.style.width || el.getAttribute('width') || ''), askedH = px(el.style.height || el.getAttribute('height') || '')
      let w = askedW > 0 ? askedW : askedH > 0 ? (askedH / img.h) * img.w : img.w
      let h = askedW > 0 && askedH > 0 ? askedH : (w / img.w) * img.h
      const k = Math.min(1, 600 / w, 860 / h) // fits an A4 page
      w *= k; h *= k
      return [new ImageRun({ data: img.bytes, type: img.type, transformation: { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) } })]
    }
    const s = this.styleOf(el, st)
    const href = el.tagName === 'A' ? el.getAttribute('href') ?? '' : ''
    if (/^(https?|mailto|tel):/i.test(href)) return [new ExternalHyperlink({ link: href, children: [...el.childNodes].flatMap((c) => this.inline(c, { ...s, link: true })) })]
    return [...el.childNodes].flatMap((c) => this.inline(c, s))
  }

  // ── blocks ─────────────────────────────────────────────────────────────────

  /** Blocks of an element: text placed directly in it is gathered into paragraphs of its own. */
  blocks(parent: HTMLElement, st: Style, para: IParagraphOptions = {}): (Paragraph | Table)[] {
    const out: (Paragraph | Table)[] = []
    const opts = { ...para, alignment: alignmentOf(parent) ?? para.alignment }
    let runs: Node[] = []
    const flush = () => {
      const has = runs.some((n) => n.textContent?.trim() || (n.nodeType === 1 && ((n as Element).tagName === 'IMG' || (n as Element).querySelector('img'))))
      if (has) out.push(new Paragraph({ ...opts, children: runs.flatMap((n) => this.inline(n, st)) }))
      runs = []
    }
    for (const n of parent.childNodes) {
      if (!isBlock(n)) { runs.push(n); continue }
      flush()
      out.push(...this.block(n, st, opts))
    }
    flush()
    return out
  }

  private block(el: HTMLElement, from: Style, para: IParagraphOptions): (Paragraph | Table)[] {
    const st = this.styleOf(el, from)
    const alignment = alignmentOf(el) ?? para.alignment
    const tag = el.tagName
    if (/^H[1-6]$/.test(tag)) return [new Paragraph({ ...para, alignment, heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6][+tag[1]! - 1], children: this.inline(el, from) })]
    if (tag === 'HR') return [new Paragraph({ border: { bottom: { color: 'CBD5E1', space: 1, style: BorderStyle.SINGLE, size: 6 } }, children: [] })]
    if (tag === 'PRE') return [new Paragraph({ ...para, children: this.inline(el, { ...st, font: 'Courier New', size: st.size ?? 20, pre: true }) })]
    if (tag === 'BLOCKQUOTE') return this.blocks(el, { ...st, italics: true, color: st.color ?? '52525B' }, { ...para, alignment, indent: { left: 720 }, border: { left: { color: '6366F1', space: 12, style: BorderStyle.SINGLE, size: 12 } } })
    if (tag === 'UL' || tag === 'OL') return this.list(el, st, 0)
    if (tag === 'TABLE') return this.table(el, st)
    const inner = this.blocks(el, st, { ...para, alignment })
    return inner.length ? inner : [new Paragraph({ ...para, alignment, children: [] })]
  }

  private list(el: HTMLElement, st: Style, level: number): (Paragraph | Table)[] {
    const ordered = el.tagName === 'OL'
    const lv = Math.min(level, 8)
    // each list restarts at 1
    const marker: IParagraphOptions = ordered ? { numbering: { reference: 'edavio-numbered', level: lv, instance: ++this.lists } } : { bullet: { level: lv } }
    const out: (Paragraph | Table)[] = []
    for (const li of el.children as HTMLCollectionOf<HTMLElement>) {
      if (li.tagName === 'UL' || li.tagName === 'OL') { out.push(...this.list(li, st, level + 1)); continue }
      const s = this.styleOf(li, st)
      let runs: Node[] = [], first = true
      const alignment = alignmentOf(li)
      const flush = () => {
        if (runs.some((n) => n.textContent?.trim() || (n.nodeType === 1 && ((n as Element).tagName === 'IMG' || (n as Element).querySelector('img')))) || (first && !li.children.length)) {
          out.push(new Paragraph({ alignment, ...(first ? marker : { indent: { left: 720 * (lv + 1) } }), children: runs.flatMap((n) => this.inline(n, s)) }))
          first = false
        }
        runs = []
      }
      for (const n of li.childNodes) {
        if (!isBlock(n)) { runs.push(n); continue }
        flush()
        if (n.tagName === 'UL' || n.tagName === 'OL') out.push(...this.list(n, s, level + 1))
        else if (n.tagName === 'P' || n.tagName === 'DIV') { runs = [...n.childNodes]; flush() }
        else { out.push(...this.block(n, s, {})); first = false }
      }
      flush()
    }
    return out
  }

  private table(el: HTMLElement, st: Style): (Paragraph | Table)[] {
    const w = el.style.width.trim()
    const px = /px$/i.test(w) ? parseFloat(w) : 0
    const pct = /%$/.test(w) ? Math.min(100, Math.max(10, Math.round(parseFloat(w)))) : 100
    const total = px ? Math.max(1200, Math.round(px * 15)) : Math.round((pct / 100) * 9000)
    const own = (sel: string) => [...el.querySelectorAll<HTMLElement>(sel)].filter((x) => x.closest('table') === el)
    const cols = own('col').map((c) => parseFloat(c.style.width || '0'))
    const sum = cols.reduce((a, b) => a + b, 0)
    const widths = cols.length && cols.every((c) => c > 0) ? cols.map((c) => Math.max(480, Math.round((c / sum) * total))) : undefined
    const busy: number[] = [] // rows a column stays covered by a cell above (rowspan)
    const rows: TableRow[] = []
    for (const tr of own('tr')) {
      const cells: TableCell[] = []
      let col = 0
      for (const cell of tr.children as HTMLCollectionOf<HTMLElement>) {
        while ((busy[col] ?? 0) > 0) col++
        const span = Math.max(1, Number(cell.getAttribute('colspan')) || 1), down = Math.max(1, Number(cell.getAttribute('rowspan')) || 1)
        for (let k = 0; k < span; k++) busy[col + k] = down
        const twips = widths?.slice(col, col + span).reduce((a, b) => a + b, 0)
        col += span
        const s = this.styleOf(cell, cell.tagName === 'TH' ? { ...st, bold: true } : st)
        const back = s.back
        const children = this.blocks(cell, { ...s, back: undefined })
        if (!children.length || children[children.length - 1] instanceof Table) children.push(new Paragraph({ children: [] })) // Word requires it
        cells.push(new TableCell({
          ...(twips ? { width: { size: twips, type: WidthType.DXA } } : {}),
          ...(span > 1 ? { columnSpan: span } : {}), ...(down > 1 ? { rowSpan: down } : {}),
          ...(back ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: back } } : {}),
          children,
        }))
      }
      for (let k = 0; k < busy.length; k++) if (busy[k]! > 0) busy[k]!--
      if (!cells.length) continue
      const h = parseFloat(tr.style.height || '0')
      rows.push(new TableRow({ ...(h > 0 ? { height: { value: Math.round(h * 15), rule: HeightRule.ATLEAST } } : {}), children: cells }))
    }
    if (!rows.length) return []
    // the empty paragraph keeps two consecutive tables from merging in Word
    return [new Table({ width: px ? { size: total, type: WidthType.DXA } : { size: pct, type: WidthType.PERCENTAGE }, ...(widths ? { columnWidths: widths } : {}), rows })]
  }
}

/** Editor HTML → Word document. */
export async function htmlToDocx(html: string, title: string): Promise<Blob> {
  const body = parseBody(html)
  const children = new Exporter(await loadImages(body)).blocks(body, {})
  if (!children.length || children[children.length - 1] instanceof Table) children.push(new Paragraph({ children: [] }))
  const formats = ['decimal', 'lowerLetter', 'lowerRoman'] as const
  return Packer.toBlob(new Document({
    title,
    numbering: { config: [{ reference: 'edavio-numbered', levels: Array.from({ length: 9 }, (_, level) => ({ level, format: formats[level % 3]!, text: `%${level + 1}.`, alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } })) }] },
    sections: [{ children }],
  }))
}
