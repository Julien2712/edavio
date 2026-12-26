# Tools guide

Everything runs on your computer. Open the command palette with **Ctrl/Cmd + K** to jump to any tool, and press **?** to see (and change) the keyboard shortcuts.

## Create / Edit
- **PDF editor** — add text, shapes, drawings, stamps, signatures; redact (text under a masked area is removed from the exported file); edit pages. Form fields stay fillable. Export a PDF.
- **Documents** — Word-style editor: DOCX, HTML, Markdown, TXT.
- **Spreadsheets** — formulas, charts, pivot tables, conditional formatting, data validation. XLSX export keeps charts and conditional formats.
- **Presentations** — themes, transitions, speaker notes (field under the slide). Export `.pptx`, **PDF** (one page per slide) or **PNG** images (ZIP).
- **Projects** — *Export project* saves an editable `.edavio` file. Open documents are also autosaved every 20 s and offered back after a crash.

## Read
PDF, DOCX, XLSX/CSV, PPTX, images, text, EPUB (without DRM), CBZ.

## Compress
PDF (levels, or a **target size** in MB — use *Estimate* to see the size of each level), images, Office documents, video/audio, ZIP/TAR.GZ creation and extraction (7Z/RAR extraction only).

## Convert
Images (JPG, PNG, WebP, AVIF), PDF ↔ images, spreadsheets, documents, audio/video. *GIF*: choose frame rate, start and duration. *Design files*: open PSD (PNG, JPG, PDF or one PNG per layer), trace an image into SVG, PDF → SVG (page image + selectable text). SVG → PNG/PDF is in the image converter. *Photo metadata (EXIF)*: view and strip camera/GPS data. *Resize & crop*: batch, with presets (square, story, avatar…) or a custom size. *QR code*: generate or scan. *Find & replace*: across several plain-text files at once (TXT, Markdown, HTML, CSV, JSON, XML, code, SRT).

## PDF tools
| Tool | Notes |
|---|---|
| Organize | merge, split, reorder, rotate, delete pages |
| Protect | AES-256 password; works on several files at once |
| Unlock | removes the password **if you know it**, or try a short list of common passwords for a forgotten weak one — it cannot break a real password |
| Redact | search a word and black it out permanently (the text is removed from the file, and the result is checked before it is saved) |
| Fill a form | fill a PDF's form fields, with an option to flatten it so it can no longer be edited |
| Watermark | text, size, opacity, angle, colour, and a repeat grid (rows × per row) that shrinks the text to fit |
| Page numbers | formats `{n}`, `{n} / {total}`, position, first number |
| Sign | draw or type a signature and place it. It is an image, **not** a certified e-signature |
| Compare | highlights changed pixels page by page, or shows both versions side by side |
| OCR | makes scanned PDFs searchable (French/English), several files at once |

Standard PDF fonts only cover Western European characters: other scripts in watermarks/page numbers are replaced by `?`.

## Download
Desktop app only. Downloads video/audio from a link with yt-dlp (installed on first use). Use it only for content you are allowed to download.

## Desktop integration
*Open with Edavio* is registered for `.pdf`, `.docx`, `.xlsx`, `.pptx`, `.csv` and `.edavio` (Edavio is not set as the default app).
