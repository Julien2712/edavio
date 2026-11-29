// After SignPath signed the Windows installer, latest.yml (read by the auto-updater) must describe the SIGNED file:
// its sha512 and size changed. Usage: node scripts/finalize-signed.mjs <latest.yml> <signed.exe>
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const [yml, exe] = process.argv.slice(2)
if (!yml || !exe) { console.error('usage: finalize-signed.mjs <latest.yml> <signed.exe>'); process.exit(1) }
const buf = fs.readFileSync(exe)
const sha512 = createHash('sha512').update(buf).digest('base64')
let text = fs.readFileSync(yml, 'utf8')
text = text.replace(/^(\s*(?:- )?sha512:).*$/gm, `$1 ${sha512}`).replace(/^(\s*size:).*$/gm, `$1 ${buf.length}`)
// the differential-download block map belongs to the unsigned file: drop its reference so a full download is used
text = text.replace(/^\s*blockMapSize:.*\n/gm, '')
fs.writeFileSync(yml, text)
console.log(`${path.basename(exe)}: size=${buf.length} sha512=${sha512.slice(0, 16)}…`)
