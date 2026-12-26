import mammoth from 'mammoth'
import { marked } from 'marked'
import { readText, sanitizeHtml } from '../shared/text'
import { htmlToDocx } from './docxExport'
import { escapeHtml } from './html'
import { rtfToHtml } from './rtf'
import { htmlToMarkdown, htmlToText } from './textExport'

export type DocFormat = 'docx' | 'txt' | 'md' | 'html' | 'rtf'

export { ACCEPTED_DOCUMENT_EXTENSIONS } from './acceptedExtensions'

export function detectDocFormat(fileName: string): DocFormat {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.docx')) return 'docx'
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md'
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html'
  if (lower.endsWith('.rtf')) return 'rtf'
  return 'txt'
}

export function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.')
  return idx > 0 ? fileName.slice(0, idx) : fileName
}

function plainTextToHtml(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  if (lines.length === 0) return '<p></p>'
  return lines
    .map((line) => (line.length > 0 ? `<p>${escapeHtml(line)}</p>` : '<p><br /></p>'))
    .join('')
}

// ── DOCX import ──────────────────────────────────────────────────────────────

interface MammothNode { type: string; children?: MammothNode[]; alignment?: string; numbering?: unknown; styleId?: string | null; styleName?: string | null }
const ALIGN: Record<string, string> = { center: 'center', right: 'right', end: 'right', both: 'justify' }

/** mammoth ignores alignment: it is carried by a style name, then turned back into CSS. */
function tagAlignment(node: MammothNode): MammothNode {
  if (node.children) node = { ...node, children: node.children.map(tagAlignment) }
  const align = node.type === 'paragraph' && !node.numbering ? ALIGN[node.alignment ?? ''] : undefined
  if (!align) return node
  const level = `${node.styleName ?? ''}`.match(/^heading ([1-6])$/i)?.[1]
  const title = /^title$/i.test(node.styleName ?? '')
  return level || title || !node.styleName || /^normal$/i.test(node.styleName) ? { ...node, styleId: null, styleName: `edavio-${align}-${level ? `h${level}` : title ? 'h1' : 'p'}` } : node
}
const DOCX_STYLES = [
  'u => u', 'highlight => mark',
  ...['center', 'right', 'justify'].flatMap((a) => ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((t) => `p[style-name='edavio-${a}-${t}'] => ${t}.edavio-${a}:fresh`)),
]

async function docxToHtml(file: File): Promise<string> {
  const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { styleMap: DOCX_STYLES, transformDocument: tagAlignment as (d: unknown) => unknown })
  return result.value.replace(/<(p|h[1-6]) class="edavio-(center|right|justify)">/g, '<$1 style="text-align:$2">')
}

/** Reads a local document file (.docx, .txt, .md, .html, .rtf) into editable HTML. */
export async function importDocumentFile(file: File): Promise<{
  html: string
  name: string
  format: DocFormat
}> {
  const format = detectDocFormat(file.name)

  if (format === 'docx') {
    return { html: sanitizeHtml(await docxToHtml(file)) || '<p></p>', name: file.name, format }
  }

  const text = await readText(file)
  let html: string
  switch (format) {
    case 'html':
      html = sanitizeHtml(text)
      break
    case 'md':
      html = sanitizeHtml(marked.parse(text, { async: false, gfm: true }))
      break
    case 'rtf':
      html = sanitizeHtml(rtfToHtml(text))
      break
    case 'txt':
    default:
      html = plainTextToHtml(text)
      break
  }

  return { html: html || '<p></p>', name: file.name, format }
}

// ── Export ───────────────────────────────────────────────────────────────────

/** Exports editor HTML into a valid .docx Blob. */
export const exportDocumentAsDocx = htmlToDocx

export function exportDocumentAsHtml(html: string, title: string): Blob {
  const fullHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 780px; margin: 40px auto; padding: 0 24px; line-height: 1.6; color: #18181b; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; }
  th, td { border: 1px solid #d4d4d8; padding: 8px 10px; text-align: left; }
  blockquote { border-left: 3px solid #4f46e5; margin: 16px 0; padding-left: 14px; color: #52525b; }
  img { max-width: 100%; height: auto; }
</style>
</head>
<body>
${html}
</body>
</html>`
  return new Blob([fullHtml], { type: 'text/html;charset=utf-8' })
}

export const exportDocumentAsMarkdown = (html: string) => new Blob([htmlToMarkdown(html)], { type: 'text/markdown;charset=utf-8' })

export const exportDocumentAsTxt = (html: string) => new Blob([htmlToText(html)], { type: 'text/plain;charset=utf-8' })
