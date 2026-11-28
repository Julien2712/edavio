import { describe, expect, it } from 'vitest'
import { gunzip, gzip, makeTar, parseTar } from '@/tools/compress/archives'

const enc = (s: string) => new TextEncoder().encode(s)
const dec = (b: Uint8Array) => new TextDecoder().decode(b)

describe('archives', () => {
  it('gzip round-trips', async () => {
    const data = enc('hello '.repeat(500))
    const z = await gzip(data)
    expect(z.length).toBeLessThan(data.length)
    expect(dec(await gunzip(z))).toBe(dec(data))
  })
  it('tar round-trips names and contents', () => {
    const tar = makeTar([{ name: 'a.txt', data: enc('A') }, { name: 'dossier/é.txt', data: enc('contenu') }])
    const out = parseTar(tar)
    expect(out.map((e) => e.name)).toEqual(['a.txt', 'dossier/é.txt'])
    expect(dec(out[1]!.data)).toBe('contenu')
  })
})
