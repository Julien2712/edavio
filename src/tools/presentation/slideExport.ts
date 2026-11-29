import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { PDFDocument } from 'pdf-lib'
import JSZip from 'jszip'
import type { Deck, Slide } from './model'
import { SLIDE_CSS, SlideView } from './SlideView'

/** The few Tailwind utilities used by SlideView (the page stylesheet does not apply inside the SVG image). */
const UTILITY_CSS = '.absolute{position:absolute}.inset-0{inset:0}.left-0{left:0}.top-0{top:0}.flex{display:flex}.flex-col{flex-direction:column}.overflow-visible{overflow:visible}'

/** Renders a slide to a canvas: the HTML view is serialised into an SVG <foreignObject>, then drawn. */
async function slideToCanvas(slide: Slide, deck: Deck, scale: number): Promise<HTMLCanvasElement> {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-99999px;top:0;pointer-events:none'
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    flushSync(() => root.render(createElement(SlideView, { slide, w: deck.w, h: deck.h })))
    const xhtml = new XMLSerializer().serializeToString(host.firstElementChild!)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${deck.w}" height="${deck.h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="color:#000;font-family:Calibri,Carlito,Arial,sans-serif"><style>${SLIDE_CSS}${UTILITY_CSS}</style>${xhtml}</div></foreignObject></svg>`
    const img = new Image()
    img.decoding = 'sync'
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('slide render failed')); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` })
    const cv = document.createElement('canvas')
    cv.width = Math.round(deck.w * scale); cv.height = Math.round(deck.h * scale)
    const g = cv.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height)
    g.drawImage(img, 0, 0, cv.width, cv.height)
    return cv
  } finally { root.unmount(); host.remove() }
}

const toBlob = (cv: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), type, q))

/** One page per slide (images: text is not selectable in this export). */
export async function exportSlidesPdf(deck: Deck): Promise<Blob> {
  const pdf = await PDFDocument.create()
  for (const sl of deck.slides) {
    const cv = await slideToCanvas(sl, deck, 2)
    const img = await pdf.embedJpg(new Uint8Array(await (await toBlob(cv, 'image/jpeg', 0.92)).arrayBuffer()))
    // slide px -> points (96 dpi)
    const w = (deck.w * 72) / 96, h = (deck.h * 72) / 96
    pdf.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h })
  }
  return new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' })
}

/** ZIP of PNG images, one per slide. */
export async function exportSlidesPng(deck: Deck): Promise<Blob> {
  const zip = new JSZip()
  const pad = String(deck.slides.length).length
  for (let i = 0; i < deck.slides.length; i++) zip.file(`slide-${String(i + 1).padStart(pad, '0')}.png`, await toBlob(await slideToCanvas(deck.slides[i]!, deck, 2), 'image/png'))
  return zip.generateAsync({ type: 'blob' })
}
