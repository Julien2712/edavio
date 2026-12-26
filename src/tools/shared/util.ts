import JSZip from 'jszip'
import i18n from '@/core/i18n'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  return pdfjs
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

/** Error whose message is meant for the user. */
export class ToolError extends Error {}

/** `name`, or "name (2).ext" when it is already in `used` (which is updated). */
export function uniqueName(used: Set<string>, name: string): string {
  const [, stem, ext] = name.match(/^(.*?)((?:\.tar)?\.[^./]+)?$/s)!
  let out = name
  for (let n = 2; used.has(out.toLowerCase()); n++) out = `${stem} (${n})${ext ?? ''}`
  used.add(out.toLowerCase())
  return out
}

export async function zipFiles(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const zip = new JSZip()
  const used = new Set<string>()
  for (const f of files) zip.file(uniqueName(used, f.name), f.blob)
  return zip.generateAsync({ type: 'blob' })
}

export function fmtSize(n: number): string {
  const lang = i18n.resolvedLanguage ?? 'en'
  const nf = (v: number, d: number) => v.toLocaleString(lang, { maximumFractionDigits: d })
  return n >= 1048576 ? `${nf(n / 1048576, n >= 10485760 ? 1 : 2)} ${lang === 'fr' ? 'Mo' : 'MB'}` : `${nf(Math.max(1, Math.round(n / 1024)), 0)} ${lang === 'fr' ? 'Ko' : 'KB'}`
}
export const baseName = (n: string) => n.replace(/\.[^.]+$/, '')

export function canvasBlob(c: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), type, q))
}

export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch {
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024
      const c = document.createElement('canvas')
      c.width = w; c.height = h
      c.getContext('2d')!.drawImage(img, 0, 0, w, h)
      return await createImageBitmap(c)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}
