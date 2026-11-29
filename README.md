# Edavio

**Documents, finally simple.** An open-source desktop app to create, edit, read, convert and compress your documents — everything runs **locally**: your files never leave your computer.

*Une application de bureau open source pour créer, modifier, lire, convertir et compresser vos documents, 100 % en local. Interface en français et en anglais.*

![Home](docs/screenshots/home.png)

## Features

| Section | What you can do |
|---|---|
| **Create / Edit** | PDF editor (text, shapes, drawing, redaction, stamps, signatures, system fonts, watermark, page numbers) · Word-style document editor (DOCX, HTML, Markdown, TXT) · Excel-style spreadsheet (formulas, charts, pivot tables, conditional formatting, validation, XLSX export with native charts) · Presentations (themes, transitions, speaker notes, presenter mode, PPTX / PDF / PNG export) · tabs and `.edavio` project files |
| **Read** | PDF (zoom, search, dark mode), DOCX, XLSX/CSV, PPTX, images (zoom, rotate, slideshow), text/Markdown/JSON/CSV, EPUB and CBZ |
| **Compress** | PDF, images, Office/ODF documents, video/audio, ZIP/TAR.GZ creation and extraction (also 7Z and RAR) |
| **Convert** | Images (incl. SVG → PNG/PDF), PSD files, image → SVG tracing, PDF ↔ images and PDF → SVG, spreadsheets, documents (DOCX ↔ PDF ↔ HTML ↔ Markdown), audio/video (MP4, WebM, animated GIF with optimised palette, MP3, WAV, FLAC…; images to JPG/PNG/WebP/AVIF) powered by ffmpeg compiled to WebAssembly |
| **PDF tools** | Merge, split, reorder, rotate pages · password protection and unlocking (known password) · watermark · page numbers · signature (drawn or typed) · side-by-side/overlay comparison of two PDFs · offline OCR (French and English) · batch mode on several files |
| **Download** | Download a video or audio from a link (YouTube and 1000+ sites) with [yt-dlp](https://github.com/yt-dlp/yt-dlp) — desktop app only, for content you have the right to download |

Light, dark and system themes · customisable shortcuts (press `?`) · autosave with recovery after a crash · recent files · "Open with Edavio" from the file explorer · compress a PDF to a target size. The app updates itself when a new release is published.

<table>
<tr>
<td><img src="docs/screenshots/spreadsheet.png" alt="Spreadsheet"></td>
<td><img src="docs/screenshots/pdf-editor.png" alt="PDF editor"></td>
</tr>
<tr>
<td><img src="docs/screenshots/presentation.png" alt="Presentations"></td>
<td><img src="docs/screenshots/pdf-tools.png" alt="PDF tools"></td>
</tr>
<tr>
<td><img src="docs/screenshots/convert.png" alt="Converter"></td>
<td><img src="docs/screenshots/home-dark.png" alt="Dark theme"></td>
</tr>
</table>

## Install

Download the latest installer from the [Releases](https://github.com/Julien2712/edavio/releases) page (`Edavio-Setup-x.y.z.exe` for Windows, `.dmg` for macOS, `.AppImage` for Linux).
The installers are not code-signed yet (see [docs/code-signing.md](docs/code-signing.md)): Windows SmartScreen may ask for confirmation on first launch.

## Development

**Requirements:** Node.js 20+

```bash
git clone https://github.com/Julien2712/edavio.git
cd edavio
npm install
npm run dev        # Electron with hot reload
```

| Command | Description |
|---|---|
| `npm run dev:web` | Browser-only mode (`http://127.0.0.1:5173`) — the video downloader needs the desktop app |
| `npm test` | Unit tests (vitest) |
| `npm run test:e2e` | End-to-end and accessibility tests (Playwright + axe; run `npx playwright install chromium` once) |
| `npx tsc -b` | Type-check |
| `npm run dist` | Build an installer into `./release` |
| `npm run release` | Build and publish to GitHub Releases (needs `GH_TOKEN`) |

### Publishing a release

```bash
npm version patch          # 1.0.0 → 1.0.1, creates the tag
git push --follow-tags     # GitHub Actions builds Windows, macOS and Linux installers
```

Installed apps check GitHub Releases on startup and offer to restart once the update is downloaded.

See also: [Contributing](CONTRIBUTING.md) · [Tools guide](docs/tools.md) · [Troubleshooting](docs/troubleshooting.md) · [Code signing](docs/code-signing.md)

## Stack

Electron · Vite · React 19 · TypeScript (strict) · Tailwind CSS v4 · Radix UI · React Router · i18next · pdfjs-dist / pdf-lib · SheetJS · mammoth / docx · pptxgenjs · JSZip · ffmpeg.wasm · tesseract.js · libarchive.js · yt-dlp (optional, downloaded on demand)

## Architecture

Each tool is an independent module implementing `ToolModule` (`src/core/tools/types.ts`) and registered in the central `ToolRegistry` (`src/tools/index.ts`). Routes, header navigation and the home page are generated from the registry.

```text
electron/            Main process: window, app:// protocol, auto-update, yt-dlp bridge
src/
├── core/            ToolModule + ToolRegistry, i18n (FR/EN)
├── components/      Layout (header, page shell), UI
├── pages/           Home, Create, Edit
├── workspace/       Tabs and .edavio project files
└── tools/           pdf · document · spreadsheet · presentation · compress · convert · read · pdftools
```

**Add a tool:** implement `ToolModule`, register it in `src/tools/index.ts`, add its `name`/`description` keys to both locale files (a test checks that FR and EN stay in sync).

## Privacy

No server, no account, no telemetry. Processing (including OCR and ffmpeg) happens on your machine. The only network access: update checks on GitHub, and — only if you use it — the video downloader.

## License

MIT — see [LICENSE](LICENSE).
