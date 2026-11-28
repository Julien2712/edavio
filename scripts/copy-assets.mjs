// Copies the OCR engine and its language data from node_modules to public/tesseract (git-ignored),
// so that OCR works fully offline, both in dev and in the packaged app.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const out = path.resolve('public', 'tesseract')
fs.mkdirSync(path.join(out, 'lang'), { recursive: true })

const pkgDir = (name) => path.dirname(require.resolve(`${name}/package.json`))
const copy = (from, to) => { if (!fs.existsSync(to) || fs.statSync(to).size !== fs.statSync(from).size) fs.copyFileSync(from, to) }

try {
  copy(path.join(pkgDir('tesseract.js'), 'dist', 'worker.min.js'), path.join(out, 'worker.min.js'))
  const core = pkgDir('tesseract.js-core')
  for (const f of ['tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js']) copy(path.join(core, f), path.join(out, f))
  for (const lang of ['eng', 'fra']) {
    copy(path.join(pkgDir(`@tesseract.js-data/${lang}`), '4.0.0_best_int', `${lang}.traineddata.gz`), path.join(out, 'lang', `${lang}.traineddata.gz`))
  }
} catch (e) {
  console.warn('[copy-assets] OCR files not copied (run npm install):', e.message)
}
