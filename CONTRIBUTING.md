# Contributing to Edavio

Thanks for helping! Edavio is local-only: **no feature may send a user's files to a server.**

## Setup

```bash
git clone https://github.com/Julien2712/edavio.git
cd edavio
npm install
npm run dev        # Electron, hot reload
npm run dev:web    # browser only (no video downloader / auto-update)
```

## Before opening a pull request

```bash
npx tsc -b            # strict TypeScript (erasableSyntaxOnly: no constructor parameter properties)
npm test              # unit tests
npm run test:e2e      # Playwright + axe accessibility checks (first time: npx playwright install chromium)
```

CI runs the same three checks plus a production build.

## Adding a tool

1. Create the page in `src/tools/<area>/` and export a lazy component.
2. Describe it with a `ToolModule` (`src/core/tools/types.ts`) and register it in `src/tools/index.ts`. Routes, header, command palette (Ctrl+K) and home page come from the registry.
3. Add the strings to **both** `src/core/i18n/locales/fr.json` and `en.json` (a test checks that the keys match).
4. Process files in the browser (pdf-lib, pdf.js, WebAssembly…). Keep heavy libraries behind dynamic `import()`.
5. Add a unit test for pure logic, and an e2e test if the tool has a flow worth protecting.

## Conventions

- UI text through `t()`; never hard-code French or English strings.
- Colours through the CSS variables in `src/index.css` (light and dark themes). Keep text contrast ≥ 4.5:1 (the e2e suite fails on serious axe violations).
- Every `<input type="file">` and icon-only button needs an accessible name.
- Commits: short imperative subject, in English or French.

## Reporting bugs

Open an issue with the tool, the file type (never attach private documents), your OS and the version shown in the installer name.
