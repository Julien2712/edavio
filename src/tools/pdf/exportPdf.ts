import {
  beginText,
  degrees,
  degreesToRadians,
  endText,
  LineCapStyle,
  LineJoinStyle,
  closePath,
  endPath,
  fill,
  fillAndStroke,
  lineTo,
  moveTo,
  setLineJoin,
  setLineWidth,
  setStrokingColor,
  stroke,
  PDFDocument,
  popGraphicsState,
  pushGraphicsState,
  BlendMode,
  rgb,
  rotateAndSkewTextRadiansAndTranslate,
  setCharacterSpacing,
  setFillingColor,
  setFontAndSize,
  showText,
  StandardFonts,
  type Color,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { polygonPoints } from './shapeGeometry'
import { baselineFromTop, lineHeightFactor, textPadding } from './fontInfo'
import { boxRot, rotateAround, spinBox, turn } from './annGeometry'
import { arrangePages, removeAnnotsUnder } from './pdfPages'
import { extractPageShapes } from './pdfShapes'
import { pruneUnreachable, stripTextUnderBoxes, type BoxRemoval } from './pdfTextRemover'
import { fontSource, pageView } from '../shared/pdfDraw'
import type { Annotation, FontFamily, PageEntry, PdfBox, Point, ShapeAnnotation } from './types'
import type { Decor } from './decor'

/** Draws one line of text; uses raw PDF operators when extra character spacing is needed. */
function drawTextLine(
  page: PDFPage,
  font: PDFFont,
  line: string,
  o: { x: number; y: number; size: number; color: Color; rotation: number; charSpacing: number },
) {
  if (!o.charSpacing) {
    page.drawText(line, {
      x: o.x,
      y: o.y,
      size: o.size,
      font,
      color: o.color,
      rotate: degrees(o.rotation),
    })
    return
  }
  const fontKey = page.node.newFontDictionary(font.name, font.ref)
  page.pushOperators(
    pushGraphicsState(),
    beginText(),
    setFillingColor(o.color),
    setFontAndSize(fontKey, o.size),
    setCharacterSpacing(o.charSpacing),
    rotateAndSkewTextRadiansAndTranslate(degreesToRadians(o.rotation), 0, 0, o.x, o.y),
    showText(font.encodeText(line)),
    endText(),
    popGraphicsState(),
  )
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '')
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean
  const num = parseInt(full, 16)
  if (Number.isNaN(num)) return rgb(0, 0, 0)
  const r = ((num >> 16) & 255) / 255
  const g = ((num >> 8) & 255) / 255
  const b = (num & 255) / 255
  return rgb(r, g, b)
}

function getStandardFontKey(family: FontFamily, bold: boolean, italic: boolean): StandardFonts {
  if (family === 'TimesRoman') {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic
    if (bold) return StandardFonts.TimesRomanBold
    if (italic) return StandardFonts.TimesRomanItalic
    return StandardFonts.TimesRoman
  }
  if (family === 'Courier') {
    if (bold && italic) return StandardFonts.CourierBoldOblique
    if (bold) return StandardFonts.CourierBold
    if (italic) return StandardFonts.CourierOblique
    return StandardFonts.Courier
  }
  if (bold && italic) return StandardFonts.HelveticaBoldOblique
  if (bold) return StandardFonts.HelveticaBold
  if (italic) return StandardFonts.HelveticaOblique
  return StandardFonts.Helvetica
}

function wrapTextLines(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const paragraphs = text.split(/\r?\n/)
  const lines: string[] = []
  const usableWidth = Math.max(20, maxWidth)

  for (const para of paragraphs) {
    if (para === '') {
      lines.push('')
      continue
    }
    const words = para.split(' ')
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (font.widthOfTextAtSize(candidate, fontSize) <= usableWidth) {
        current = candidate
      } else {
        if (current) lines.push(current)
        // If single word exceeds width, break by character
        if (font.widthOfTextAtSize(word, fontSize) > usableWidth) {
          let chunk = ''
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= usableWidth) {
              chunk += ch
            } else {
              if (chunk) lines.push(chunk)
              chunk = ch
            }
          }
          current = chunk
        } else {
          current = word
        }
      }
    }
    if (current) lines.push(current)
  }
  return lines
}

async function dataUrlToPngOrJpgBytes(
  dataUrl: string,
): Promise<{ kind: 'png' | 'jpg'; bytes: Uint8Array }> {
  const isJpg = /^data:image\/jpe?g/i.test(dataUrl)
  const isPng = /^data:image\/png/i.test(dataUrl)

  if (isJpg || isPng) {
    const res = await fetch(dataUrl)
    const buf = await res.arrayBuffer()
    return { kind: isJpg ? 'jpg' : 'png', bytes: new Uint8Array(buf) }
  }

  // Convert WebP / SVG / GIF to PNG via an offscreen canvas
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Failed to load image for PDF export'))
    el.src = dataUrl
  })
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth || 300
  canvas.height = img.naturalHeight || 150
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  const pngUrl = canvas.toDataURL('image/png')
  const res = await fetch(pngUrl)
  const buf = await res.arrayBuffer()
  return { kind: 'png', bytes: new Uint8Array(buf) }
}

/** Point of a turned annotation, where it is seen on the page */
const spun = (a: Extract<Annotation, { width: number }>, x: number, y: number) => rotateAround({ x, y }, { x: a.x + a.width / 2, y: a.y + a.height / 2 }, boxRot(a))

const overlaps = (a: PdfBox, b: PdfBox) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0

export interface ExportResult {
  bytes: Uint8Array
  /** 1-based pages where something could not be removed from under an erased area (an image, or text in an unusual font) */
  covered: number[]
}

/**
 * Builds the final PDF inside the original document, so that its form fields, links, bookmarks and metadata survive.
 * What an erased area hides is really taken out of the page, not only painted over.
 */
export async function exportAnnotatedPdf(params: {
  rawBytes: Uint8Array
  pdfjsDoc: PDFDocumentProxy
  pages: PageEntry[]
  annotations: Annotation[]
  decor?: Decor
  flatten?: boolean
}): Promise<ExportResult> {
  const { pdfjsDoc, pages, annotations, decor, flatten } = params

  // Content hidden by the "erase" areas
  const removals: BoxRemoval[] = []
  for (const entry of pages) {
    if (entry.originalIndex === null) continue
    const areas = annotations.filter((a): a is ShapeAnnotation => a.type === 'redact' && a.pageId === entry.id)
    if (!areas.length) continue
    const src = await pdfjsDoc.getPage(entry.originalIndex + 1)
    const vp = src.getViewport({ scale: 1, rotation: turn(src.rotate + entry.userRotation) })
    removals.push({
      originalPageIndex: entry.originalIndex,
      boxes: areas.map((a) => {
        const p = vp.convertToPdfPoint(a.x, a.y) as [number, number], q = vp.convertToPdfPoint(a.x + a.width, a.y + a.height) as [number, number]
        return { x0: Math.min(p[0], q[0]), y0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), y1: Math.max(p[1], q[1]) }
      }),
    })
  }
  const stripped = await stripTextUnderBoxes(params.rawBytes, removals)
  const covered = new Set<number>()
  for (const r of removals) {
    const images = (await extractPageShapes(stripped.bytes, r.originalPageIndex)).filter((s) => s.kind === 'image')
    if (stripped.uncertain.has(r.originalPageIndex) || images.some((s) => r.boxes.some((b) => overlaps(b, s.box)))) {
      covered.add(pages.findIndex((p) => p.originalIndex === r.originalPageIndex) + 1)
    }
  }

  const outDoc = await PDFDocument.load(stripped.bytes)
  for (const r of removals) removeAnnotsUnder(outDoc, r.originalPageIndex, r.boxes)
  const outPages = arrangePages(outDoc, pages.map((p) => ({ index: p.originalIndex, width: p.baseWidth, height: p.baseHeight })))

  const pickFont = fontSource(outDoc)
  const getFont = (text: string, family: FontFamily, bold: boolean, italic: boolean) => {
    const builtin = family === 'Helvetica' || family === 'TimesRoman' || family === 'Courier'
    return pickFont(text, getStandardFontKey(builtin ? family : 'Helvetica', bold, italic), builtin ? null : family, bold, italic)
  }

  const imageCache = new Map<string, PDFImage>()
  const getImage = async (dataUrl: string) => {
    let img = imageCache.get(dataUrl)
    if (!img) {
      const { kind, bytes } = await dataUrlToPngOrJpgBytes(dataUrl)
      img = kind === 'jpg' ? await outDoc.embedJpg(bytes) : await outDoc.embedPng(bytes)
      imageCache.set(dataUrl, img)
    }
    return img
  }

  let pageNo = 0
  for (const entry of pages) {
    const outPage = outPages[pageNo++]!
    let totalRotation = turn(entry.userRotation)
    if (entry.originalIndex !== null) totalRotation = turn((await pdfjsDoc.getPage(entry.originalIndex + 1)).rotate + entry.userRotation)
    outPage.setRotation(degrees(totalRotation))
    let { width: vw, height: vh, toPdf: vpToPdf } = pageView(outPage)
    if (entry.originalIndex !== null) {
      // same maths as the screen (pages with their own unit size included)
      const vp = (await pdfjsDoc.getPage(entry.originalIndex + 1)).getViewport({ scale: 1, rotation: totalRotation })
      vw = vp.width
      vh = vp.height
      vpToPdf = (vx, vy) => {
        const pt = vp.convertToPdfPoint(vx, vy)
        return [pt[0], pt[1]]
      }
    }

    const pageAnns = annotations.filter((a) => a.pageId === entry.id)

    for (const ann of pageAnns) {
      if (ann.type === 'rect' || ann.type === 'redact') {
        const corners = [
          vpToPdf(ann.x, ann.y),
          vpToPdf(ann.x + ann.width, ann.y),
          vpToPdf(ann.x + ann.width, ann.y + ann.height),
          vpToPdf(ann.x, ann.y + ann.height),
        ]
        const xs = corners.map((c) => c[0])
        const ys = corners.map((c) => c[1])
        const minX = Math.min(...xs)
        const minY = Math.min(...ys)
        const maxX = Math.max(...xs)
        const maxY = Math.max(...ys)

        outPage.drawRectangle({
          x: minX,
          y: minY,
          width: maxX - minX,
          height: maxY - minY,
          color: ann.fillColor ? hexToRgb(ann.fillColor) : undefined,
          borderColor: ann.strokeWidth > 0 ? hexToRgb(ann.color) : undefined,
          borderWidth: ann.strokeWidth,
          opacity: ann.opacity,
          borderOpacity: ann.opacity,
          blendMode: ann.underlay ? BlendMode.Multiply : undefined,
        })
      } else if (ann.type === 'polygon') {
        const pts = polygonPoints(ann.polygon ?? 'triangle', ann.x, ann.y, ann.width, ann.height).map(([x, y]) => {
          const p = spun(ann, x, y)
          return vpToPdf(p.x, p.y)
        })
        const ops = [pushGraphicsState()]
        const hasFill = !!ann.fillColor
        const hasStroke = ann.strokeWidth > 0
        if (hasFill) ops.push(setFillingColor(hexToRgb(ann.fillColor!)))
        if (hasStroke) {
          ops.push(setStrokingColor(hexToRgb(ann.color)), setLineWidth(ann.strokeWidth), setLineJoin(LineJoinStyle.Round))
        }
        pts.forEach(([px, py], i) => ops.push(i === 0 ? moveTo(px, py) : lineTo(px, py)))
        ops.push(closePath())
        if (hasFill && hasStroke) ops.push(fillAndStroke())
        else if (hasFill) ops.push(fill())
        else if (hasStroke) ops.push(stroke())
        else ops.push(endPath())
        ops.push(popGraphicsState())
        outPage.pushOperators(...ops)
      } else if (ann.type === 'ellipse') {
        const [cx, cy] = vpToPdf(ann.x + ann.width / 2, ann.y + ann.height / 2)
        const swapped = totalRotation === 90 || totalRotation === 270
        const xScale = (swapped ? ann.height : ann.width) / 2
        const yScale = (swapped ? ann.width : ann.height) / 2
        outPage.drawEllipse({
          x: cx,
          y: cy,
          xScale,
          yScale,
          color: ann.fillColor ? hexToRgb(ann.fillColor) : undefined,
          borderColor: ann.strokeWidth > 0 ? hexToRgb(ann.color) : undefined,
          borderWidth: ann.strokeWidth,
          opacity: ann.opacity,
          borderOpacity: ann.opacity,
        })
      } else if (ann.type === 'line' || ann.type === 'arrow') {
        const [sx, sy] = vpToPdf(ann.x1, ann.y1)
        const [ex, ey] = vpToPdf(ann.x2, ann.y2)
        const col = hexToRgb(ann.color)
        outPage.drawLine({
          start: { x: sx, y: sy },
          end: { x: ex, y: ey },
          thickness: ann.strokeWidth,
          color: col,
          lineCap: LineCapStyle.Round,
        })

        if (ann.type === 'arrow') {
          const angle = Math.atan2(ann.y2 - ann.y1, ann.x2 - ann.x1)
          const headLen = Math.max(10, ann.strokeWidth * 4)
          const p1: Point = {
            x: ann.x2 - headLen * Math.cos(angle - Math.PI / 6),
            y: ann.y2 - headLen * Math.sin(angle - Math.PI / 6),
          }
          const p2: Point = {
            x: ann.x2 - headLen * Math.cos(angle + Math.PI / 6),
            y: ann.y2 - headLen * Math.sin(angle + Math.PI / 6),
          }
          const [ax1, ay1] = vpToPdf(p1.x, p1.y)
          const [ax2, ay2] = vpToPdf(p2.x, p2.y)
          outPage.drawLine({
            start: { x: ex, y: ey },
            end: { x: ax1, y: ay1 },
            thickness: ann.strokeWidth,
            color: col,
            lineCap: LineCapStyle.Round,
          })
          outPage.drawLine({
            start: { x: ex, y: ey },
            end: { x: ax2, y: ay2 },
            thickness: ann.strokeWidth,
            color: col,
            lineCap: LineCapStyle.Round,
          })
        }
      } else if (ann.type === 'draw' || ann.type === 'highlight') {
        if (ann.points.length < 2) continue
        const col = hexToRgb(ann.color)
        for (let i = 1; i < ann.points.length; i++) {
          const prevPt = ann.points[i - 1]
          const curPt = ann.points[i]
          if (!prevPt || !curPt) continue
          const [sx, sy] = vpToPdf(prevPt.x, prevPt.y)
          const [ex, ey] = vpToPdf(curPt.x, curPt.y)
          outPage.drawLine({
            start: { x: sx, y: sy },
            end: { x: ex, y: ey },
            thickness: ann.strokeWidth,
            color: col,
            opacity: ann.opacity,
            lineCap: LineCapStyle.Round,
          })
        }
      } else if (ann.type === 'image' || ann.type === 'sign') {
        const img = await getImage(ann.dataUrl)
        const corner = spun(ann, ann.x, ann.y + ann.height)
        const [px, py] = vpToPdf(corner.x, corner.y)
        outPage.drawImage(img, {
          x: px,
          y: py,
          width: ann.width,
          height: ann.height,
          rotate: degrees(totalRotation - boxRot(ann)),
        })
      } else if (ann.type === 'text') {
        if (ann.backgroundColor) {
          const seen = spinBox(ann, ann.rot)
          const corners = [vpToPdf(seen.x, seen.y), vpToPdf(seen.x + seen.width, seen.y + seen.height)]
          const xs = corners.map((c) => c[0])
          const ys = corners.map((c) => c[1])
          const minX = Math.min(...xs)
          const minY = Math.min(...ys)
          outPage.drawRectangle({
            x: minX,
            y: minY,
            width: Math.max(...xs) - minX,
            height: Math.max(...ys) - minY,
            color: hexToRgb(ann.backgroundColor),
          })
        }
        if (!ann.text.trim()) continue
        const pad = textPadding(ann.compact)
        const { font, text } = await getFont(ann.text.replace(/\t/g, '    '), ann.fontFamily, ann.bold, ann.italic)
        // Text taken from a PDF line never wraps; typed text wraps inside its box
        const lines = ann.compact
          ? text.split(/\r?\n/)
          : wrapTextLines(text, font, ann.fontSize, ann.width - pad * 2)
        const lineHeight = ann.fontSize * lineHeightFactor(ann.compact)
        // Same baseline as the on-screen box, computed from the real font metrics
        const firstBaseline = baselineFromTop(ann.fontFamily, ann.fontSize, ann.compact)
        const col = hexToRgb(ann.color)

        lines.forEach((line, idx) => {
          if (!line) return
          const vx = ann.x + pad
          const vy = ann.y + firstBaseline + idx * lineHeight
          const at = spun(ann, vx, vy)
          const [px, py] = vpToPdf(at.x, at.y)
          drawTextLine(outPage, font, line, {
            x: px,
            y: py,
            size: ann.fontSize,
            color: col,
            rotation: totalRotation - boxRot(ann),
            charSpacing: ann.letterSpacing ?? 0,
          })
        })
      }
    }

    if (entry.mirrored) {
      // Flip the whole page (original content + annotations) left/right as displayed
      const box = outPage.getCropBox()
      const horizontalIsX = totalRotation === 0 || totalRotation === 180
      const m = horizontalIsX
        ? [-1, 0, 0, 1, 2 * box.x + box.width, 0]
        : [1, 0, 0, -1, 0, 2 * box.y + box.height]
      const start = outDoc.context.register(
        outDoc.context.stream(`q ${m.join(' ')} cm\n`),
      )
      const end = outDoc.context.register(outDoc.context.stream('\nQ'))
      outPage.node.wrapContentStreams(start, end)
    }

    if (decor) {
      // Draws text whose baseline-left sits at visual (vx, vy) (y down), rotated by `ang` degrees counter-clockwise on screen.
      const put = async (raw: string, isBold: boolean, size: number, cx: number, cy: number, ang: number, color: string, opacity = 1) => {
        const { font: f, text } = await getFont(raw, 'Helvetica', isBold, false)
        const w = f.widthOfTextAtSize(text, size)
        const rad = (ang * Math.PI) / 180
        const ux = Math.cos(rad), uy = -Math.sin(rad) // visual unit vector along the text
        const sx = cx - ux * (w / 2) + -uy * size * 0.35
        const sy = cy - uy * (w / 2) + ux * size * 0.35
        const p0 = vpToPdf(sx, sy)
        const p1 = vpToPdf(sx + ux * 100, sy + uy * 100)
        const theta = (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI
        outPage.drawText(text, { x: p0[0], y: p0[1], size, font: f, color: hexToRgb(color), rotate: degrees(theta), opacity })
      }
      if (decor.watermark?.text) await put(decor.watermark.text, true, decor.watermark.size, vw / 2, vh / 2, decor.watermark.angle, decor.watermark.color, decor.watermark.opacity)
      const hs = decor.hfSize ?? 10, hc = decor.hfColor ?? '#374151'
      if (decor.header) await put(decor.header, false, hs, vw / 2, 20 + hs / 2, 0, hc)
      if (decor.footer) await put(decor.footer, false, hs, vw / 2, vh - 20 - hs / 2, 0, hc)
      const pn = decor.pageNumbers
      if (pn && !(pn.skipFirst && pageNo === 1)) {
        const label = pn.format.replaceAll('{n}', String(pageNo + pn.start - 1)).replaceAll('{total}', String(pages.length + pn.start - 1))
        const { font } = await getFont(label, 'Helvetica', false, false)
        const w = font.widthOfTextAtSize(label, pn.size)
        const cy = pn.pos.startsWith('top') ? 24 + pn.size / 2 : vh - 24 - pn.size / 2
        const cx = pn.pos.endsWith('center') ? vw / 2 : pn.pos.endsWith('right') ? vw - 36 - w / 2 : 36 + w / 2
        await put(label, false, pn.size, cx, cy, 0, pn.color)
      }
    }
  }

  await pruneUnreachable(outDoc) // nothing of the deleted pages may stay in the file
  const saved = await outDoc.save()
  if (!flatten) return { bytes: saved, covered: [...covered].sort((a, b) => a - b) }

  // Full rasterized flatten: render each exported page at 2x DPI so text, forms, and annotations become non-editable images
  const pdfjs = await import('pdfjs-dist')
  const doc = await pdfjs.getDocument({ data: saved.slice() }).promise
  const flatDoc = await PDFDocument.create()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const baseVp = page.getViewport({ scale: 1 })
    const vp = page.getViewport({ scale: 2 })
    canvas.width = Math.round(vp.width)
    canvas.height = Math.round(vp.height)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise
    const jpgBytes = await new Promise<Uint8Array>((resolve) => {
      canvas.toBlob(async (blob) => {
        resolve(new Uint8Array(await blob!.arrayBuffer()))
      }, 'image/jpeg', 0.92)
    })
    const img = await flatDoc.embedJpg(jpgBytes)
    const flatPage = flatDoc.addPage([baseVp.width, baseVp.height])
    flatPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height })
  }
  return { bytes: await flatDoc.save(), covered: [] }
}
