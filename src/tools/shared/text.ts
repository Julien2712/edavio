import DOMPurify from 'dompurify'

/** Text of a file whatever its encoding: UTF-8/UTF-16 (BOM), UTF-8, else Windows-1252 (older Windows files, Excel CSV). */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('windows-1252').decode(bytes) }
}
export const readText = async (file: Blob) => decodeText(new Uint8Array(await file.arrayBuffer()))

/**
 * The only way HTML coming from a file may enter the page. Removes scripts, event handlers, javascript: links and
 * the tags that act on the whole app (style, link, meta, base, forms…).
 */
export function sanitizeHtml(raw: string): string {
  const root = DOMPurify.sanitize(raw, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'link', 'meta', 'base', 'form', 'input', 'button', 'select', 'textarea', 'dialog', 'audio', 'video'],
    FORBID_ATTR: ['id', 'name', 'contenteditable', 'popover'],
    RETURN_DOM: true,
  }) as HTMLElement
  // a document must not draw over the app
  for (const el of root.querySelectorAll<HTMLElement>('[style]')) { el.style.removeProperty('position'); el.style.removeProperty('z-index') }
  return root.innerHTML
}
