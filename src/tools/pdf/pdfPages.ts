import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFPage, PDFPageLeaf, PDFPageTree, PDFRef } from 'pdf-lib'
import type { PdfBox } from './types'

const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate']

/** Makes a page independent: nothing inherited from the page tree, and its own lists of contents and annotations. */
function detach(leaf: PDFPageLeaf) {
  for (const k of INHERITED) {
    const key = PDFName.of(k)
    if (leaf.get(key)) continue
    const v = leaf.getInheritableAttribute(key)
    if (v) leaf.set(key, v)
  }
  for (const k of ['Contents', 'Annots']) {
    const v = leaf.lookup(PDFName.of(k))
    if (v instanceof PDFArray) leaf.set(PDFName.of(k), v.clone())
  }
}

function widgetsOf(leaf: PDFPageLeaf): PDFRef[] {
  const annots = leaf.lookup(PDFName.of('Annots'))
  return annots instanceof PDFArray ? annots.asArray().filter((r): r is PDFRef => r instanceof PDFRef) : []
}

/** Takes form widgets out of the form, with the fields that have no widget left. */
function dropWidgets(doc: PDFDocument, gone: Set<PDFRef>) {
  if (!gone.size) return
  const form = doc.catalog.lookup(PDFName.of('AcroForm'))
  const clean = (list: PDFArray, seen: Set<PDFRef>) => {
    for (let i = list.size() - 1; i >= 0; i--) {
      const ref = list.get(i)
      if (ref instanceof PDFRef && gone.has(ref)) { list.remove(i); continue }
      if (ref instanceof PDFRef) { if (seen.has(ref)) continue; seen.add(ref) }
      const field = list.lookup(i)
      const kids = field instanceof PDFDict ? field.lookup(PDFName.of('Kids')) : undefined
      if (!(kids instanceof PDFArray) || !kids.size()) continue
      clean(kids, seen)
      if (!kids.size()) { list.remove(i); if (ref instanceof PDFRef) doc.context.delete(ref) }
    }
  }
  const fields = form instanceof PDFDict ? form.lookup(PDFName.of('Fields')) : undefined
  if (fields instanceof PDFArray) clean(fields, new Set())
  for (const ref of gone) doc.context.delete(ref)
}

/** Removes the form fields, comments and links lying under the given areas (they are painted above the page). */
export function removeAnnotsUnder(doc: PDFDocument, pageIndex: number, boxes: PdfBox[]) {
  const leaf = doc.getPages()[pageIndex]?.node
  const annots = leaf?.lookup(PDFName.of('Annots'))
  if (!(annots instanceof PDFArray)) return
  const gone = new Set<PDFRef>()
  for (let i = annots.size() - 1; i >= 0; i--) {
    const a = annots.lookup(i)
    const r = a instanceof PDFDict ? a.lookup(PDFName.of('Rect')) : undefined
    if (!(r instanceof PDFArray) || r.size() !== 4) continue
    const [x0, y0, x1, y1] = [0, 1, 2, 3].map((k) => { const n = r.lookup(k); return n instanceof PDFNumber ? n.asNumber() : 0 }) as [number, number, number, number]
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    if (!boxes.some((b) => cx >= b.x0 && cx <= b.x1 && cy >= b.y0 && cy <= b.y1)) continue
    const ref = annots.get(i)
    if (ref instanceof PDFRef) gone.add(ref)
    annots.remove(i)
  }
  dropWidgets(doc, gone)
}

/** Rewrites the page list of a document. `index: null` adds a blank page; the pages left out are deleted for good. */
export function arrangePages(doc: PDFDocument, wanted: { index: number | null; width: number; height: number }[]): PDFPage[] {
  const src = doc.getPages()
  const { context } = doc
  src.forEach((p) => detach(p.node))
  const tree = PDFPageTree.withContext(context)
  tree.set(PDFName.of('Count'), PDFNumber.of(wanted.length))
  const treeRef = context.register(tree)
  const kids = tree.lookup(PDFName.of('Kids'), PDFArray)
  const used = new Set<number>()
  const out = wanted.map(({ index, width, height }) => {
    let page = index === null ? undefined : src[index]
    if (!page) {
      const leaf = PDFPageLeaf.withContextAndParent(context, treeRef)
      page = PDFPage.of(leaf, context.register(leaf), doc)
      page.setSize(width, height)
    } else if (used.has(index!)) {
      const leaf = page.node.clone() as PDFPageLeaf
      detach(leaf)
      page = PDFPage.of(leaf, context.register(leaf), doc)
    }
    if (index !== null) used.add(index)
    page.node.set(PDFName.of('Parent'), treeRef)
    kids.push(page.ref)
    return page
  })
  const gone = new Set<PDFRef>()
  const kept = new Set(out.flatMap((p) => widgetsOf(p.node)))
  src.forEach((p, i) => {
    if (used.has(i)) return
    for (const r of widgetsOf(p.node)) if (!kept.has(r)) gone.add(r)
    context.delete(p.ref)
  })
  dropWidgets(doc, gone)
  doc.catalog.set(PDFName.of('Pages'), treeRef)
  // pdf-lib keeps its own copy of the page list
  const inner = doc as unknown as { pageCache: { invalidate: () => void }; pageCount: number | undefined }
  inner.pageCache.invalidate()
  inner.pageCount = wanted.length
  return out
}

/** Adds a copy of a page at the end of the file, so that a duplicated page can be edited without touching the original one. */
export async function appendPageCopy(bytes: Uint8Array, index: number): Promise<{ bytes: Uint8Array; index: number }> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false })
  const n = doc.getPageCount()
  const size = { width: 0, height: 0 }
  arrangePages(doc, [...Array.from({ length: n }, (_, i) => ({ index: i, ...size })), { index, ...size }])
  return { bytes: await doc.save(), index: n }
}
