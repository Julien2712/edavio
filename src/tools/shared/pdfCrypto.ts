import wasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url'

interface Q {
  callMain: (a: string[]) => number
  FS: { writeFile: (p: string, d: Uint8Array) => void; readFile: (p: string) => Uint8Array }
}

/** True when the error means "wrong or missing password". */
export const isPasswordError = (e: unknown) => /password/i.test(String((e as Error)?.message ?? e)) || (e as { name?: string })?.name === 'PasswordException'

/** Removes the password of a PDF whose password is known (qpdf compiled to WebAssembly, runs locally). */
export async function decryptPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const utf8 = new TextEncoder().encode(password)
  // older PDFs store accented passwords in Latin-1, recent ones in UTF-8
  const tries = [utf8]
  if (/[^\x00-\x7f]/.test(password) && !/[^\x00-\xff]/.test(password)) tries.unshift(Uint8Array.from(password, (ch) => ch.charCodeAt(0)))
  let error: unknown
  for (const pw of tries) {
    try {
      return await runDecrypt(bytes, pw)
    } catch (e) {
      error = e
    }
  }
  // this qpdf build does not say why it failed: pdf.js tells a wrong password from a damaged file
  const { loadPdfJs } = await import('./util')
  const task = (await loadPdfJs()).getDocument({ data: bytes.slice(), password })
  try {
    await task.promise
  } catch (e) {
    if (isPasswordError(e)) throw e
  } finally {
    void task.destroy()
  }
  throw error
}

const runDecrypt = (bytes: Uint8Array, password: Uint8Array) =>
  runQpdf(bytes, ['--password-file=/pw', '--password-mode=bytes', '--decrypt', '/in.pdf', '/out.pdf'], { '/pw': password })

/** Protects a PDF (AES 256 bits). Any character is accepted in the password. */
export function encryptPdf(bytes: Uint8Array, userPassword: string, ownerPassword: string, allow: { print: boolean; copy: boolean; edit: boolean }): Promise<Uint8Array> {
  const args = [
    '--encrypt', userPassword, ownerPassword, '256',
    `--print=${allow.print ? 'full' : 'none'}`, `--extract=${allow.copy ? 'y' : 'n'}`, `--modify=${allow.edit ? 'all' : 'none'}`, '--accessibility=y', '--',
    '/in.pdf', '/out.pdf',
  ]
  return runQpdf(bytes, args)
}

/** Exit code of one qpdf run, and its virtual file system. Messages go to the console: this build does not hand them over. */
async function qpdfRun(args: string[], files: Record<string, Uint8Array>): Promise<{ code: number; fs: Q['FS'] }> {
  const { default: createModule } = await import('@neslinesli93/qpdf-wasm')
  // the shipped typings only cover a subset of the Emscripten module
  const qpdf = await (createModule as unknown as (o: object) => Promise<Q>)({ locateFile: () => wasmUrl, noInitialRun: true })
  for (const [path, data] of Object.entries(files)) qpdf.FS.writeFile(path, data)
  let code = 0
  try {
    code = qpdf.callMain(args)
  } catch (e) {
    code = typeof e === 'number' ? e : (e as { status?: number })?.status ?? 2
  }
  return { code, fs: qpdf.FS }
}

async function runQpdf(bytes: Uint8Array, args: string[], extra: Record<string, Uint8Array> = {}): Promise<Uint8Array> {
  const { code, fs } = await qpdfRun(args, { '/in.pdf': bytes, ...extra })
  if (code === 0 || code === 3) return fs.readFile('/out.pdf') // 3 = warnings only
  throw new Error('qpdf failed')
}

/** "/Encrypt" is always written in clear in the trailer of a protected file. */
function mentionsEncryption(b: Uint8Array): boolean {
  const key = [47, 69, 110, 99, 114, 121, 112, 116]
  for (let i = b.indexOf(47); i >= 0; i = b.indexOf(47, i + 1)) if (key.every((c, k) => b[i + k] === c)) return true
  return false
}

/**
 * Bytes that pdf-lib can really edit. Many PDFs open without asking anything but are still encrypted
 * (only printing or copying is restricted): edited as they are, they come out blank or damaged.
 * Throws a password error (see isPasswordError) when the file cannot be opened without its password.
 */
export async function editablePdfBytes(bytes: Uint8Array): Promise<Uint8Array> {
  return mentionsEncryption(bytes) ? decryptPdf(bytes, '') : bytes
}

/**
 * A short list of passwords people commonly set on their own PDFs (birth years, "1234", company
 * name placeholders…). Tried locally, on the file's owner behalf, to recover a forgotten but weak
 * password — never a substitute for remembering it, and no help at all against a strong one: a
 * real attack would need to try billions of combinations, which this cannot and will not do.
 */
export const COMMON_PDF_PASSWORDS = [
  '1234', '12345', '123456', '1234567', '12345678', '123456789', '0000', '00000000',
  '1111', '11111111', 'password', 'motdepasse', 'azerty', 'qwerty', 'admin', 'guest',
  'document', 'pdf', 'confidential', 'confidentiel', 'facture', 'invoice',
]

/** Tries a short list of common passwords locally; returns the decrypted bytes and the password that worked, or null. */
export async function tryCommonPasswords(
  bytes: Uint8Array,
  extra: string[] = [],
  onProgress?: (i: number, total: number) => void,
): Promise<{ bytes: Uint8Array; password: string } | null> {
  const list = [...new Set([...extra.map((s) => s.trim()).filter(Boolean), ...COMMON_PDF_PASSWORDS])]
  for (const [i, pw] of list.entries()) {
    onProgress?.(i + 1, list.length)
    try {
      return { bytes: await decryptPdf(bytes, pw), password: pw }
    } catch {
      // wrong password: try the next one
    }
  }
  return null
}
