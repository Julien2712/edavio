import wasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url'

interface Q {
  callMain: (a: string[]) => number
  FS: { writeFile: (p: string, d: Uint8Array) => void; readFile: (p: string) => Uint8Array }
}

/** Removes the password of a PDF whose password is known (qpdf compiled to WebAssembly, runs locally). */
export async function decryptPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const { default: createModule } = await import('@neslinesli93/qpdf-wasm')
  const logs: string[] = []
  // the shipped typings only cover a subset of the Emscripten module
  const qpdf = await (createModule as unknown as (o: object) => Promise<Q>)({
    locateFile: () => wasmUrl,
    noInitialRun: true,
    print: (s: string) => logs.push(s),
    printErr: (s: string) => logs.push(s),
  })
  qpdf.FS.writeFile('/in.pdf', bytes)
  let code = 0
  try {
    code = qpdf.callMain([`--password=${password}`, '--decrypt', '/in.pdf', '/out.pdf'])
  } catch (e) {
    code = typeof e === 'number' ? e : 2
  }
  if (code !== 0 && code !== 3) throw new Error(logs.join('\n') || 'qpdf failed') // 3 = warnings only
  return qpdf.FS.readFile('/out.pdf')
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
