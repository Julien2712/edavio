# Troubleshooting

**Windows says "Windows protected your PC".** The installer is not code-signed yet. Click *More info* → *Run anyway*. See [code-signing.md](code-signing.md).

**`npm run dev` fails with "Cannot find package …" / "Failed to resolve import …".** A dependency was added: run `npm install` again after `git pull`.

**Video download fails.** Update yt-dlp from the Download page, make sure Node.js is on your PATH (needed by some sites), and retry. Private, age-restricted or DRM-protected videos cannot be downloaded. The app must be the desktop version, not `dev:web`.

**Audio/video conversion is slow.** ffmpeg runs in WebAssembly (no GPU) and converts one file at a time. Lower the resolution or use a short sample first.

**OCR finds no text.** Use a sharper scan; OCR supports French and English only.

**"Wrong password" when unlocking.** Passwords are case-sensitive. PDFs protected with a certificate are not supported.

**PPTX looks different from PowerPoint.** The importer approximates gradients, SmartArt and charts, and ignores custom geometry. Keep the original file; `.ppt` is not supported (save it as `.pptx` first).

**Lost work after a crash.** Reopen the app: a dialog offers to restore the autosaved documents.

**Reset local data.** Settings (theme, shortcuts, recent files) are stored in the app's local storage; delete the app data folder (`%APPDATA%/Edavio` on Windows) to reset everything.
