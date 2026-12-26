import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { getFontBytes } from '@/lib/systemFonts'

export interface PageView {
  /** size of the page as displayed (crop box, rotation applied) */
  width: number
  height: number
  /** clockwise rotation of the page; also the counter-clockwise angle to give to drawn content so that it looks upright */
  rotation: 0 | 90 | 180 | 270
  /** displayed position (origin top-left, y down) → PDF coordinates */
  toPdf: (vx: number, vy: number) => [number, number]
}

export function pageView(page: PDFPage): PageView {
  const media = page.getMediaBox(), crop = page.getCropBox()
  let x0 = Math.max(media.x, crop.x), y0 = Math.max(media.y, crop.y)
  let x1 = Math.min(media.x + media.width, crop.x + crop.width), y1 = Math.min(media.y + media.height, crop.y + crop.height)
  if (x1 <= x0 || y1 <= y0) { x0 = media.x; y0 = media.y; x1 = media.x + media.width; y1 = media.y + media.height }
  const rotation = ((((Math.round(page.getRotation().angle / 90) * 90) % 360) + 360) % 360) as PageView['rotation']
  const side = rotation % 180 !== 0
  return {
    width: side ? y1 - y0 : x1 - x0,
    height: side ? x1 - x0 : y1 - y0,
    rotation,
    toPdf: (vx, vy) =>
      rotation === 0 ? [x0 + vx, y1 - vy] : rotation === 90 ? [x0 + vy, y0 + vx] : rotation === 180 ? [x1 - vx, y0 + vy] : [x1 - vy, y1 - vx],
  }
}

function encodes(font: PDFFont, ch: string): boolean {
  try { font.encodeText(ch); return true } catch { return false }
}

const LOOKALIKE: Record<string, string> = { '\u2212': '-', '\u2010': '-', '\u2011': '-', '\u2192': '->', '\u2190': '<-', '\u2264': '<=', '\u2265': '>=', '\u2713': 'x', '\u2714': 'x', '\u200b': '', '\ufeff': '' }

/** Text that the font can draw: what it does not know is replaced instead of making the whole export fail. */
export function drawableText(text: string, font: PDFFont): string {
  let out = ''
  for (const ch of text) {
    if (ch === '\n' || ch === '\r') out += ch
    else if (ch === '\t') out += '  '
    else if (/\s/.test(ch) && !encodes(font, ch)) out += ' '
    else if (encodes(font, ch)) out += ch
    else {
      const alt = LOOKALIKE[ch] ?? ch.normalize('NFKD').replace(/\p{M}/gu, '')
      out += alt !== ch && [...alt].every((c) => encodes(font, c)) ? alt : '?'
    }
  }
  return out
}

const FALLBACK_FAMILIES = ['Segoe UI', 'Arial', 'Arial Unicode MS', 'Segoe UI Symbol', 'Microsoft YaHei', 'Yu Gothic', 'Malgun Gothic', 'Helvetica Neue', 'Noto Sans', 'DejaVu Sans', 'Liberation Sans']

interface Glyphs { hasGlyphForCodePoint?: (c: number) => boolean }

/** Fonts of one output document. Text outside the built-in character set goes to an installed font that has it. */
export function fontSource(doc: PDFDocument) {
  doc.registerFontkit(fontkit)
  const std = new Map<string, Promise<PDFFont>>()
  const sys = new Map<string, Promise<{ font: () => Promise<PDFFont>; glyphs: Glyphs } | null>>()

  const standard = (key: StandardFonts) => {
    let f = std.get(key)
    if (!f) std.set(key, (f = doc.embedFont(key)))
    return f
  }
  const system = (family: string, bold: boolean, italic: boolean) => {
    const id = `${family}|${bold}|${italic}`
    let f = sys.get(id)
    if (!f) {
      f = (async () => {
        try {
          const bytes = await getFontBytes(family, bold, italic)
          if (!bytes) return null
          let font: Promise<PDFFont> | undefined // embedded only if it is really used
          return { glyphs: fontkit.create(bytes) as unknown as Glyphs, font: () => (font ??= doc.embedFont(bytes, { subset: true })) }
        } catch { return null }
      })()
      sys.set(id, f)
    }
    return f
  }
  const has = (g: Glyphs, text: string) => [...text].every((ch) => /\s/.test(ch) || (g.hasGlyphForCodePoint?.(ch.codePointAt(0)!) ?? true))

  /** `family` null = the built-in font `key`; otherwise an installed font, `key` being used when it is missing. */
  return async (text: string, key: StandardFonts, family: string | null = null, bold = false, italic = false): Promise<{ font: PDFFont; text: string }> => {
    const own = family ? await system(family, bold, italic) : null
    if (own && has(own.glyphs, text)) return { font: await own.font(), text }
    const base = await standard(key)
    const plain = [...text].every((ch) => /\s/.test(ch) || encodes(base, ch))
    if (!plain) {
      for (const f of FALLBACK_FAMILIES) {
        const s = await system(f, bold, italic)
        if (s && has(s.glyphs, text)) return { font: await s.font(), text }
      }
    }
    if (own) return { font: await own.font(), text }
    return { font: base, text: drawableText(text, base) }
  }
}
