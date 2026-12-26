import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  StandardFontEmbedder,
  StandardFonts,
} from 'pdf-lib'
import type { PdfBox } from './types'

export interface TextSuppression {
  kind: 'text'
  id: string
  originalPageIndex: number
  /** Baseline start X in raw PDF user space */
  pdfX: number
  /** Baseline end X in raw PDF user space */
  pdfMaxX: number
  /** Baseline Y in raw PDF user space */
  pdfY: number
  /** Approximate font size in PDF points */
  pdfFontSize: number
}

export type Matrix = [number, number, number, number, number, number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

export function mulMat(m1: Matrix, m2: Matrix): Matrix {
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ]
}

export interface Token {
  kind: 'op' | 'num' | 'str' | 'hex' | 'name' | 'array' | 'dict' | 'inline-img'
  raw: string
  num?: number
  start: number
  end: number
}

function isWs(ch: string) {
  return ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\0'
}

function isDelim(ch: string) {
  return (
    isWs(ch) ||
    ch === '(' ||
    ch === ')' ||
    ch === '<' ||
    ch === '>' ||
    ch === '[' ||
    ch === ']' ||
    ch === '{' ||
    ch === '}' ||
    ch === '/' ||
    ch === '%'
  )
}

export function tokenizeContentStream(src: string): Token[] {
  const tokens: Token[] = []
  const len = src.length
  let i = 0

  while (i < len) {
    const ch = src[i]!
    if (isWs(ch)) {
      i++
      continue
    }
    if (ch === '%') {
      while (i < len && src[i] !== '\n' && src[i] !== '\r') i++
      continue
    }
    if (ch === '(') {
      const start = i
      i++
      let depth = 1
      while (i < len && depth > 0) {
        const c = src[i]!
        if (c === '\\') {
          i += 2
          continue
        }
        if (c === '(') depth++
        else if (c === ')') depth--
        i++
      }
      tokens.push({ kind: 'str', raw: src.slice(start, i), start, end: i })
      continue
    }
    if (ch === '<') {
      const start = i
      if (src[i + 1] === '<') {
        i += 2
        let depth = 1
        while (i < len && depth > 0) {
          if (src[i] === '<' && src[i + 1] === '<') {
            depth++
            i += 2
          } else if (src[i] === '>' && src[i + 1] === '>') {
            depth--
            i += 2
          } else if (src[i] === '(') {
            i++
            let sd = 1
            while (i < len && sd > 0) {
              if (src[i] === '\\') i += 2
              else {
                if (src[i] === '(') sd++
                else if (src[i] === ')') sd--
                i++
              }
            }
          } else {
            i++
          }
        }
        tokens.push({ kind: 'dict', raw: src.slice(start, i), start, end: i })
      } else {
        i++
        while (i < len && src[i] !== '>') i++
        if (i < len) i++
        tokens.push({ kind: 'hex', raw: src.slice(start, i), start, end: i })
      }
      continue
    }
    if (ch === '[') {
      const start = i
      i++
      let depth = 1
      while (i < len && depth > 0) {
        const c = src[i]!
        if (c === '(') {
          i++
          let sd = 1
          while (i < len && sd > 0) {
            if (src[i] === '\\') i += 2
            else {
              if (src[i] === '(') sd++
              else if (src[i] === ')') sd--
              i++
            }
          }
        } else if (c === '<' && src[i + 1] !== '<') {
          i++
          while (i < len && src[i] !== '>') i++
          if (i < len) i++
        } else if (c === '[') {
          depth++
          i++
        } else if (c === ']') {
          depth--
          i++
        } else {
          i++
        }
      }
      tokens.push({ kind: 'array', raw: src.slice(start, i), start, end: i })
      continue
    }
    if (ch === '/') {
      const start = i
      i++
      while (i < len && !isDelim(src[i]!)) i++
      tokens.push({ kind: 'name', raw: src.slice(start, i), start, end: i })
      continue
    }

    const start = i
    while (i < len && !isDelim(src[i]!)) i++
    if (i === start) {
      i++
      continue
    }
    const raw = src.slice(start, i)

    if (raw === 'BI') {
      // Skip inline image until EI
      while (i < len) {
        if (isWs(src[i]!) && src.slice(i + 1, i + 3) === 'EI' && (i + 3 >= len || isDelim(src[i + 3]!))) {
          i += 3
          break
        }
        i++
      }
      tokens.push({ kind: 'inline-img', raw: src.slice(start, i), start, end: i })
      continue
    }

    const asNum = Number(raw)
    if (raw !== '' && !Number.isNaN(asNum) && /^[-+]?(\d+\.?\d*|\.\d+)$/.test(raw)) {
      tokens.push({ kind: 'num', raw, num: asNum, start, end: i })
    } else {
      tokens.push({ kind: 'op', raw, start, end: i })
    }
  }

  return tokens
}

export function decodeStreamLatin1(stream: PDFRawStream): string {
  const bytes = decodePDFRawStream(stream).decode()
  let out = ''
  const chunk = 8192
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return out
}

export function encodeLatin1(str: string): Uint8Array {
  const bytes = new Uint8Array(str.length)
  for (let i = 0; i < str.length; i++) {
    bytes[i] = str.charCodeAt(i) & 0xff
  }
  return bytes
}

// ── Fonts: how far each character code moves the pen ─────────────────────────

interface FontMetrics {
  bytesPerCode: 1 | 2
  /** advance in text space units (1 = font size) */
  width: (code: number) => number
}

const numOf = (o: unknown): number | undefined => (o instanceof PDFNumber ? o.asNumber() : undefined)

const STANDARD: [RegExp, StandardFonts][] = [
  [/courier.*(bold.*(obl|ital))/i, StandardFonts.CourierBoldOblique], [/courier.*bold/i, StandardFonts.CourierBold], [/courier.*(obl|ital)/i, StandardFonts.CourierOblique], [/courier/i, StandardFonts.Courier],
  [/times.*bold.*ital/i, StandardFonts.TimesRomanBoldItalic], [/times.*bold/i, StandardFonts.TimesRomanBold], [/times.*ital/i, StandardFonts.TimesRomanItalic], [/times/i, StandardFonts.TimesRoman],
  [/(helvetica|arial).*bold.*(obl|ital)/i, StandardFonts.HelveticaBoldOblique], [/(helvetica|arial).*bold/i, StandardFonts.HelveticaBold], [/(helvetica|arial).*(obl|ital)/i, StandardFonts.HelveticaOblique], [/helvetica|arial/i, StandardFonts.Helvetica],
]
const ANSI = new TextDecoder('windows-1252')

/** null when the widths cannot be known for sure (exotic encodings, vertical writing). */
function readMetrics(font: PDFDict): FontMetrics | null {
  const subtype = font.lookup(PDFName.of('Subtype'))
  const kind = subtype instanceof PDFName ? subtype.decodeText() : ''
  if (kind === 'Type0') {
    const enc = font.lookup(PDFName.of('Encoding'))
    if (!(enc instanceof PDFName) || enc.decodeText() !== 'Identity-H') return null
    const list = font.lookup(PDFName.of('DescendantFonts'))
    const cid = list instanceof PDFArray ? list.lookup(0) : undefined
    if (!(cid instanceof PDFDict)) return null
    const dw = numOf(cid.lookup(PDFName.of('DW'))) ?? 1000
    const map = new Map<number, number>()
    const w = cid.lookup(PDFName.of('W'))
    if (w instanceof PDFArray) {
      for (let i = 0; i < w.size();) {
        const first = numOf(w.lookup(i)) ?? 0
        const next = w.lookup(i + 1)
        if (next instanceof PDFArray) {
          for (let k = 0; k < next.size(); k++) map.set(first + k, numOf(next.lookup(k)) ?? dw)
          i += 2
        } else {
          const last = Math.min(numOf(next) ?? first, 65535), v = numOf(w.lookup(i + 2)) ?? dw
          for (let k = first; k <= last; k++) map.set(k, v)
          i += 3
        }
      }
    }
    return { bytesPerCode: 2, width: (c) => (map.get(c) ?? dw) / 1000 }
  }
  let unit = 0.001
  if (kind === 'Type3') {
    const fm = font.lookup(PDFName.of('FontMatrix'))
    unit = (fm instanceof PDFArray ? numOf(fm.lookup(0)) : undefined) ?? 0.001
  }
  const widths = font.lookup(PDFName.of('Widths'))
  if (widths instanceof PDFArray) {
    const first = numOf(font.lookup(PDFName.of('FirstChar'))) ?? 0
    const desc = font.lookup(PDFName.of('FontDescriptor'))
    const missing = desc instanceof PDFDict ? numOf(desc.lookup(PDFName.of('MissingWidth'))) ?? 0 : 0
    return { bytesPerCode: 1, width: (c) => ((c >= first && c < first + widths.size() ? numOf(widths.lookup(c - first)) : undefined) ?? missing) * unit }
  }
  const base = font.lookup(PDFName.of('BaseFont'))
  const std = base instanceof PDFName ? STANDARD.find(([re]) => re.test(base.decodeText()))?.[1] : undefined
  if (!std) return null
  const embedder = StandardFontEmbedder.for(std as unknown as Parameters<typeof StandardFontEmbedder.for>[0])
  const cache = new Map<number, number>()
  return {
    bytesPerCode: 1,
    width: (c) => {
      let v = cache.get(c)
      if (v === undefined) {
        try { v = embedder.widthOfTextAtSize(ANSI.decode(new Uint8Array([c])), 1) } catch { v = 0 }
        cache.set(c, v)
      }
      return v
    },
  }
}

/** Bytes of a PDF string token: (literal) or <hex>. */
function stringBytes(raw: string): number[] {
  const out: number[] = []
  if (raw[0] === '<') {
    const hex = raw.replace(/[^0-9a-fA-F]/g, '')
    for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2).padEnd(2, '0'), 16))
    return out
  }
  const s = raw.slice(1, -1)
  const ESC: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12 }
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\') { out.push(s.charCodeAt(i) & 255); continue }
    const c = s[++i] ?? ''
    const oct = s.slice(i, i + 3).match(/^[0-7]{1,3}/)?.[0]
    if (oct) { out.push(parseInt(oct, 8) & 255); i += oct.length - 1 }
    else if (c === '\r') { if (s[i + 1] === '\n') i++ }
    else if (c !== '\n') out.push(ESC[c] ?? c.charCodeAt(0) & 255)
  }
  return out
}

const showParts = (tok: Token): (number[] | number)[] =>
  tok.kind === 'array'
    ? tokenizeContentStream(tok.raw.slice(1, -1)).flatMap((t): (number[] | number)[] => (t.kind === 'num' ? [t.num!] : t.kind === 'str' || t.kind === 'hex' ? [stringBytes(t.raw)] : []))
    : [stringBytes(tok.raw)]

const toHex = (b: number[]) => `<${b.map((x) => x.toString(16).padStart(2, '0')).join('')}>`

/**
 * Private copy of a page's (or form's) resources, made only when a rewritten form has to be plugged in.
 * Forms are often shared by several pages (letterheads…): the shared one is never modified.
 */
export class ResourceEditor {
  copy: PDFDict | null = null
  private doc: PDFDocument
  private base: PDFDict | undefined
  constructor(doc: PDFDocument, base: PDFDict | undefined) {
    this.doc = doc
    this.base = base
  }

  /** Registers the new content of `form` and returns the name under which it can be painted. */
  addForm(form: PDFRawStream, content: string, resources: PDFDict | null): string {
    const stream = this.doc.context.flateStream(encodeLatin1(content))
    for (const [k, v] of form.dict.entries()) if (!['Length', 'Filter', 'DecodeParms'].includes(k.decodeText())) stream.dict.set(k, v)
    if (resources) stream.dict.set(PDFName.of('Resources'), resources)
    if (!this.copy) {
      this.copy = this.base ? this.base.clone() : this.doc.context.obj({})
      const x = this.copy.lookup(PDFName.of('XObject'))
      this.copy.set(PDFName.of('XObject'), x instanceof PDFDict ? x.clone() : this.doc.context.obj({}))
    }
    const xobjects = this.copy.lookup(PDFName.of('XObject'), PDFDict)
    const key = xobjects.uniqueKey('EdForm')
    xobjects.set(key, this.doc.context.register(stream))
    return key.toString()
  }
}

interface TextState { font: FontMetrics | null; size: number; tc: number; tw: number; th: number; rise: number; tl: number }

function processContentString(params: {
  src: string
  initialCtm: Matrix
  targets: TextSuppression[]
  boxes: PdfBox[]
  matchedIds: Set<string>
  /** set when text may remain under a box because its font could not be measured */
  uncertain: { value: boolean }
  resources?: PDFDict
  doc: PDFDocument
  /** forms being processed, to stop on a form that paints itself */
  visitedXObjects: Set<string>
}): { output: string; changed: boolean; resources: PDFDict | null } {
  const { src, initialCtm, targets, boxes, matchedIds, uncertain, resources, doc, visitedXObjects } = params
  const tokens = tokenizeContentStream(src)
  const replacements: { start: number; end: number; text: string }[] = []
  const fonts = new Map<string, FontMetrics | null>()
  const editor = new ResourceEditor(doc, resources)

  let ctm: Matrix = [...initialCtm]
  let ts: TextState = { font: null, size: 0, tc: 0, tw: 0, th: 1, rise: 0, tl: 0 }
  const stack: { ctm: Matrix; ts: TextState }[] = []
  let tm: Matrix = [...IDENTITY]
  let tlm: Matrix = [...IDENTITY]
  let inText = false
  const operands: Token[] = []

  const numAt = (idxFromEnd: number): number => operands[operands.length - idxFromEnd]?.num ?? 0
  const lastSix = (): Matrix => [numAt(6), numAt(5), numAt(4), numAt(3), numAt(2), numAt(1)]
  const newLine = (tx: number, ty: number) => { tlm = mulMat([1, 0, 0, 1, tx, ty], tlm); tm = [...tlm] }

  /** Target whose run contains a point of the baseline, measured along the writing direction. */
  const findTarget = (eff: Matrix, slack: number): TextSuppression | undefined => {
    const len = Math.hypot(eff[0], eff[1]) || 1
    const ux = eff[0] / len, uy = eff[1] / len
    return targets.find((t) => {
      const dx = eff[4] - t.pdfX, dy = eff[5] - t.pdfY
      const along = dx * ux + dy * uy, across = Math.abs(dy * ux - dx * uy)
      return across <= Math.max(4, t.pdfFontSize * 0.45) && along >= -slack * t.pdfFontSize && along < t.pdfMaxX - t.pdfX - t.pdfFontSize * 0.05
    })
  }
  const inBox = (x: number, y: number) => boxes.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1)

  /** Handles one text-showing operator: moves the pen, and rewrites the operator without the removed characters. */
  const show = (arg: Token, start: number, end: number, before: string) => {
    if (!ts.font) {
      const eff = mulMat(tm, ctm)
      const hit = findTarget(eff, 0.3)
      if (boxes.length) uncertain.value = true
      if (hit) matchedIds.add(hit.id)
      if (hit || inBox(eff[4], eff[5])) replacements.push({ start, end, text: `${before}() Tj` })
      return
    }
    const { font, size, tc, tw, th, rise } = ts
    const out: (number[] | number)[] = []
    let removed = false
    const gap = (n: number) => { if (typeof out[out.length - 1] === 'number') (out[out.length - 1] as number) += n; else out.push(n) }
    for (const part of showParts(arg)) {
      if (typeof part === 'number') {
        tm = mulMat([1, 0, 0, 1, (-part / 1000) * size * th, 0], tm)
        gap(part)
        continue
      }
      let keep: number[] = []
      for (let i = 0; i + font.bytesPerCode <= part.length; i += font.bytesPerCode) {
        const code = font.bytesPerCode === 2 ? part[i]! * 256 + part[i + 1]! : part[i]!
        const w = font.width(code)
        const move = w * size + tc + (font.bytesPerCode === 1 && code === 32 ? tw : 0)
        const eff = mulMat(tm, ctm)
        const at = mulMat([1, 0, 0, 1, (w * size * th) / 2, rise + size * 0.3], eff)
        const hit = findTarget(eff, 0.08)
        if (hit) matchedIds.add(hit.id)
        if ((hit || inBox(at[4], at[5])) && size) {
          removed = true
          if (keep.length) { out.push(keep); keep = [] }
          gap((-move * 1000) / size)
        } else for (let k = 0; k < font.bytesPerCode; k++) keep.push(part[i + k]!)
        tm = mulMat([1, 0, 0, 1, move * th, 0], tm)
      }
      if (keep.length) out.push(keep)
    }
    if (removed) replacements.push({ start, end, text: `${before}[${out.map((p) => (typeof p === 'number' ? String(Math.round(p * 1000) / 1000) : toHex(p))).join(' ')}] TJ` })
  }

  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx]!
    if (tok.kind !== 'op') {
      operands.push(tok)
      continue
    }
    const arg = operands[operands.length - 1]
    switch (tok.raw) {
      case 'q': stack.push({ ctm: [...ctm], ts: { ...ts } }); break
      case 'Q': { const p = stack.pop(); if (p) { ctm = p.ctm; ts = p.ts } break }
      case 'cm': if (operands.length >= 6) ctm = mulMat(lastSix(), ctm); break
      case 'BT': inText = true; tm = [...IDENTITY]; tlm = [...IDENTITY]; break
      case 'ET': inText = false; break
      case 'Tf': {
        const name = operands[operands.length - 2]?.raw.slice(1) ?? ''
        let f = fonts.get(name)
        if (f === undefined) {
          const dict = resources?.lookup(PDFName.of('Font'))
          const obj = dict instanceof PDFDict ? dict.lookup(PDFName.of(name)) : undefined
          try { f = obj instanceof PDFDict ? readMetrics(obj) : null } catch { f = null }
          fonts.set(name, f)
        }
        ts = { ...ts, font: f, size: numAt(1) }
        break
      }
      case 'Tc': ts = { ...ts, tc: numAt(1) }; break
      case 'Tw': ts = { ...ts, tw: numAt(1) }; break
      case 'Tz': ts = { ...ts, th: numAt(1) / 100 }; break
      case 'Ts': ts = { ...ts, rise: numAt(1) }; break
      case 'TL': ts = { ...ts, tl: numAt(1) }; break
      case 'Tm': if (inText && operands.length >= 6) { tm = lastSix(); tlm = [...tm] } break
      case 'Td': if (inText) newLine(numAt(2), numAt(1)); break
      case 'TD': if (inText) { ts = { ...ts, tl: -numAt(1) }; newLine(numAt(2), numAt(1)) } break
      case 'T*': if (inText) newLine(0, -ts.tl); break
      case 'Tj':
      case 'TJ': if (inText && arg) show(arg, arg.start, tok.end, ''); break
      case "'": if (inText && arg) { newLine(0, -ts.tl); show(arg, arg.start, tok.end, 'T* ') } break
      case '"':
        if (inText && arg && operands.length >= 3) {
          const aw = operands[operands.length - 3]!, ac = operands[operands.length - 2]!
          ts = { ...ts, tw: aw.num ?? 0, tc: ac.num ?? 0 }
          newLine(0, -ts.tl)
          show(arg, aw.start, tok.end, `${aw.raw} Tw ${ac.raw} Tc T* `)
        }
        break
      case 'Do': {
        const xobjDict = resources?.lookup(PDFName.of('XObject'))
        if (arg?.kind !== 'name' || !(xobjDict instanceof PDFDict)) break
        const rawName = arg.raw.slice(1)
        const ref = xobjDict.get(PDFName.of(rawName))
        const key = ref instanceof PDFRef ? ref.toString() : rawName
        const form = xobjDict.lookup(PDFName.of(rawName))
        if (!(form instanceof PDFRawStream) || visitedXObjects.has(key)) break
        const subtype = form.dict.lookup(PDFName.of('Subtype'))
        if (!(subtype instanceof PDFName) || subtype.decodeText() !== 'Form') break
        const m = form.dict.lookup(PDFName.of('Matrix'))
        const matrix = (m instanceof PDFArray && m.size() === 6 ? [0, 1, 2, 3, 4, 5].map((i) => numOf(m.lookup(i)) ?? 0) : [...IDENTITY]) as Matrix
        const own = form.dict.lookup(PDFName.of('Resources'))
        const inner = processContentString({ ...params, src: decodeStreamLatin1(form), initialCtm: mulMat(matrix, ctm), resources: own instanceof PDFDict ? own : resources, visitedXObjects: new Set([...visitedXObjects, key]) })
        if (!inner.changed) break
        replacements.push({ start: arg.start, end: arg.end, text: editor.addForm(form, inner.output, inner.resources) })
        break
      }
    }
    operands.length = 0
  }

  if (replacements.length === 0) return { output: src, changed: false, resources: null }

  // tagged PDFs repeat the text in the markers around it
  for (const t of tokens) {
    if (t.kind === 'dict' && /\/ActualText/.test(t.raw)) replacements.push({ start: t.start, end: t.end, text: t.raw.replace(/\/ActualText\s*(<[^>]*>|\((?:\\.|[^\\)])*\))/gs, '') })
  }
  replacements.sort((a, b) => a.start - b.start)
  let out = ''
  let cursor = 0
  for (const r of replacements) {
    out += src.slice(cursor, r.start) + r.text
    cursor = r.end
  }
  out += src.slice(cursor)
  return { output: out, changed: true, resources: editor.copy }
}

/** Drops every object nothing refers to any more: replaced content would otherwise stay readable in the file. */
export async function pruneUnreachable(doc: PDFDocument): Promise<void> {
  await doc.flush()
  const { context } = doc
  const seen = new Set<PDFRef>()
  const t = context.trailerInfo
  const todo: unknown[] = [t.Root, t.Info, t.ID, t.Encrypt]
  while (todo.length) {
    const o = todo.pop()
    if (o instanceof PDFRef) { if (!seen.has(o)) { seen.add(o); todo.push(context.lookup(o)) } }
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) todo.push(v)
    else if (o instanceof PDFArray) for (const v of o.asArray()) todo.push(v)
    else if (o instanceof PDFStream) todo.push(o.dict)
  }
  for (const [ref] of context.enumerateIndirectObjects()) if (!seen.has(ref)) context.delete(ref)
}

export interface BoxRemoval { originalPageIndex: number; boxes: PdfBox[] }

/** Removes the characters lying under the given boxes. `uncertain` lists the pages where some text could not be measured. */
export async function stripTextUnderBoxes(rawBytes: Uint8Array, removals: BoxRemoval[]): Promise<{ bytes: Uint8Array; uncertain: Set<number> }> {
  const { bytes, uncertain } = await strip(rawBytes, [], removals)
  return { bytes, uncertain }
}

/**
 * Strips suppressed text operators from the given PDF bytes.
 * Returns updated PDF bytes and the IDs of suppressions that were actually removed from PDF streams.
 */
export async function stripSuppressedTextFromPdf(
  rawBytes: Uint8Array,
  suppressions: TextSuppression[],
): Promise<{ bytes: Uint8Array; matchedIds: Set<string> }> {
  const { bytes, matchedIds } = await strip(rawBytes, suppressions, [])
  return { bytes, matchedIds }
}

async function strip(rawBytes: Uint8Array, suppressions: TextSuppression[], removals: BoxRemoval[]) {
  const matchedIds = new Set<string>()
  const uncertain = new Set<number>()
  const pagesToDo = new Set([...suppressions, ...removals].map((s) => s.originalPageIndex))
  if (!pagesToDo.size) return { bytes: rawBytes, matchedIds, uncertain }

  const doc = await PDFDocument.load(rawBytes)
  const pdfPages = doc.getPages()
  let anyPageChanged = false

  for (const pageIdx of pagesToDo) {
    const page = pdfPages[pageIdx]
    const contents = page?.node.Contents()
    if (!page || !contents) continue

    const streams: PDFRawStream[] = []
    if (contents instanceof PDFRawStream) streams.push(contents)
    else if (contents instanceof PDFArray) {
      for (let i = 0; i < contents.size(); i++) {
        const s = contents.lookup(i)
        if (s instanceof PDFRawStream) streams.push(s)
      }
    }
    if (!streams.length) continue

    const unsure = { value: false }
    const result = processContentString({
      // one source: BT/ET or q/Q may span several streams
      src: streams.map(decodeStreamLatin1).join('\n'),
      initialCtm: IDENTITY,
      targets: suppressions.filter((s) => s.originalPageIndex === pageIdx),
      boxes: removals.filter((r) => r.originalPageIndex === pageIdx).flatMap((r) => r.boxes),
      matchedIds,
      uncertain: unsure,
      resources: page.node.Resources(),
      doc,
      visitedXObjects: new Set(),
    })
    if (unsure.value) uncertain.add(pageIdx)
    if (!result.changed) continue
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(encodeLatin1(result.output))))
    if (result.resources) page.node.set(PDFName.of('Resources'), result.resources)
    anyPageChanged = true
  }

  if (!anyPageChanged) return { bytes: rawBytes, matchedIds, uncertain }
  await pruneUnreachable(doc)
  return { bytes: await doc.save(), matchedIds, uncertain }
}
