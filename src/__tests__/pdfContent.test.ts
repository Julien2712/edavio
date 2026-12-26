import { PDFArray, PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream, degrees } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { stripSuppressedTextFromPdf, stripTextUnderBoxes } from '@/tools/pdf/pdfTextRemover'
import { appendPageCopy, arrangePages, removeAnnotsUnder } from '@/tools/pdf/pdfPages'
import { growBox, spinBox, turnAnnotation } from '@/tools/pdf/annGeometry'
import { drawableText, pageView } from '@/tools/shared/pdfDraw'
import type { Annotation } from '@/tools/pdf/types'

/** Everything readable in the file, orphan objects included. */
async function dump(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes)
  let s = ''
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    if (o instanceof PDFRawStream) { try { s += Buffer.from(decodePDFRawStream(o).decode()).toString('latin1') } catch { /* binary */ } }
    else s += o.toString()
  }
  return s + s.replace(/<([0-9A-Fa-f]+)>/g, (_, h: string) => Buffer.from(h, 'hex').toString('latin1'))
}

async function withContent(ops: string, form?: string) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 400])
  const font = await doc.embedFont(StandardFonts.Helvetica)
  page.node.setFontDictionary(PDFName.of('F1'), font.ref)
  if (form) {
    const res = doc.context.obj({ Font: { F1: font.ref } })
    const ref = doc.context.register(doc.context.flateStream(form, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 400, 400], Resources: res }))
    page.node.setXObject(PDFName.of('X1'), ref)
    const second = doc.addPage([400, 400])
    second.node.setXObject(PDFName.of('X1'), ref)
    second.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream('/X1 Do')))
  }
  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(ops)))
  return { bytes: await doc.save(), font }
}
const target = (font: { widthOfTextAtSize: (s: string, n: number) => number }, before: string, text: string, y = 300, x = 50) => {
  const from = x + font.widthOfTextAtSize(before, 12)
  return { kind: 'text' as const, id: text, originalPageIndex: 0, pdfX: from, pdfMaxX: from + font.widthOfTextAtSize(text, 12), pdfY: y, pdfFontSize: 12 }
}

describe('text removal', () => {
  it('removes only the wanted part of a line, and leaves no copy in the file', async () => {
    const { bytes, font } = await withContent('BT /F1 12 Tf 50 300 Td (Code ) Tj (SECRET) Tj ( fin) Tj ET')
    const r = await stripSuppressedTextFromPdf(bytes, [target(font, 'Code ', 'SECRET')])
    expect(r.matchedIds.has('SECRET')).toBe(true)
    const all = await dump(r.bytes)
    expect(all).not.toContain('SECRET')
    expect(all).toContain('Code ')
    expect(all).toContain(' fin')
  })

  it('cuts inside a single string', async () => {
    const { bytes, font } = await withContent('BT /F1 12 Tf 50 300 Td [(Le mot )-10(SECRET reste)] TJ ET')
    const all = await dump((await stripSuppressedTextFromPdf(bytes, [target(font, 'Le mot ', 'SECRET')])).bytes)
    expect(all).not.toContain('SECRET')
    expect(all).toContain(' reste')
  })

  it('does not change a form shared with another page', async () => {
    const { bytes, font } = await withContent('q /X1 Do Q', 'BT /F1 12 Tf 50 300 Td (SECRET) Tj ET')
    const r = await stripSuppressedTextFromPdf(bytes, [target(font, '', 'SECRET')])
    const doc = await PDFDocument.load(r.bytes)
    const forms = doc.getPages().map((p) => {
      const x = p.node.Resources()!.lookup(PDFName.of('XObject')) as never as { keys: () => PDFName[]; lookup: (k: PDFName) => PDFRawStream }
      const used = Buffer.from(decodePDFRawStream((p.node.Contents() instanceof PDFArray ? (p.node.Contents() as PDFArray).lookup(0) : p.node.Contents()) as PDFRawStream).decode()).toString('latin1')
      return x.keys().filter((k) => used.includes(k.toString())).map((k) => Buffer.from(decodePDFRawStream(x.lookup(k)).decode()).toString('latin1')).join()
    })
    expect(forms[0]).not.toContain('SECRET')
    expect(forms[1]).toContain('SECRET')
  })

  it('removes what lies under a box, and only that', async () => {
    const { bytes } = await withContent('BT /F1 12 Tf 14 TL 50 300 Td (Haut) Tj T* (MILIEU) Tj T* (Bas) Tj ET')
    const r = await stripTextUnderBoxes(bytes, [{ originalPageIndex: 0, boxes: [{ x0: 40, y0: 284, x1: 200, y1: 297 }] }])
    const all = await dump(r.bytes)
    expect(all).not.toContain('MILIEU')
    expect(all).toContain('Haut')
    expect(all).toContain('Bas')
    expect(r.uncertain.size).toBe(0)
  })
})

describe('page list', () => {
  it('forgets deleted pages, keeps form fields, and separates duplicated pages', async () => {
    const src = await PDFDocument.create()
    for (const n of ['Un', 'DEUXIEME', 'Trois']) {
      const p = src.addPage([300, 300])
      p.drawText(n, { x: 20, y: 200 })
      const f = src.getForm().createTextField(`champ${n}`)
      f.setText(`valeur${n}`)
      f.addToPage(p, { x: 20, y: 50, width: 100, height: 20 })
    }
    const size = { width: 300, height: 300 }
    const doc = await PDFDocument.load(await src.save())
    const pages = arrangePages(doc, [{ index: 2, ...size }, { index: null, ...size }, { index: 0, ...size }])
    pages[1]!.drawText('Blanche', { x: 10, y: 10 })
    const { pruneUnreachable } = await import('@/tools/pdf/pdfTextRemover')
    await pruneUnreachable(doc)
    const out = await PDFDocument.load(await doc.save())
    expect(out.getPageCount()).toBe(3)
    expect(out.getForm().getFields().map((f) => f.getName()).sort()).toEqual(['champTrois', 'champUn'])
    expect(await dump(await out.save())).not.toContain('DEUXIEME')

    const dup = await appendPageCopy(await src.save(), 1)
    expect(dup.index).toBe(3)
    const d2 = await PDFDocument.load(dup.bytes)
    expect(d2.getPageCount()).toBe(4)
    removeAnnotsUnder(d2, 0, [{ x0: 0, y0: 40, x1: 200, y1: 80 }])
    expect(d2.getForm().getFields()).toHaveLength(2)
  })
})

describe('geometry', () => {
  it('four quarter turns bring every annotation back', () => {
    const anns = [
      { type: 'text', x: 10, y: 20, width: 100, height: 30 },
      { type: 'rect', x: 10, y: 20, width: 100, height: 30 },
      { type: 'line', x1: 1, y1: 2, x2: 30, y2: 40 },
      { type: 'draw', points: [{ x: 5, y: 6 }] },
    ] as unknown as Annotation[]
    for (const a of anns) {
      let r = a
      let [w, h] = [300, 500]
      for (let i = 0; i < 4; i++) { r = turnAnnotation(r, w, h, 90); [w, h] = [h, w] }
      expect(r).toMatchObject(a as object)
      const back = turnAnnotation(turnAnnotation(a, 300, 500, 90), 500, 300, 270)
      expect(back).toMatchObject(a as object)
    }
  })
  it('keeps the start of a turned text in place while it grows', () => {
    const b = { x: 100, y: 100, width: 80, height: 20, rot: 90 as const }
    const seen = spinBox(b, 90), next = spinBox(growBox(b, 120, 20), 90)
    expect([next.x, next.y, next.height]).toEqual([seen.x, seen.y, 120])
  })
  it('page view follows rotation and crop box', async () => {
    const doc = await PDFDocument.create()
    const p = doc.addPage([400, 600])
    p.setCropBox(50, 100, 300, 400)
    p.setRotation(degrees(90))
    const v = pageView(p)
    expect([v.width, v.height]).toEqual([400, 300])
    expect(v.toPdf(0, 0)).toEqual([50, 100])
    const font = await doc.embedFont(StandardFonts.Helvetica)
    expect(drawableText('Prix → 10 € œuvre ≥ 日', font)).toBe('Prix -> 10 € œuvre >= ?')
  })
})
