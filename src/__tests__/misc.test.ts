import { describe, expect, it } from 'vitest'
import { parseRanges } from '@/tools/pdftools/ranges'
import { POLYGONS } from '@/tools/pdf/shapeGeometry'
// @ts-expect-error plain JS module shared with the Electron main process
import { asciiName, safeName } from '../../electron/names.mjs'
import fr from '@/core/i18n/locales/fr.json'
import en from '@/core/i18n/locales/en.json'
import { ToolRegistry } from '@/tools'
import { projectBlob, projectFilename } from '@/workspace/project'

const keys = (o: unknown, p = ''): string[] =>
  typeof o === 'object' && o !== null ? Object.entries(o).flatMap(([k, v]) => keys(v, p ? `${p}.${k}` : k)) : [p]

describe('page ranges', () => {
  it('parses lists and ranges, clipped to the page count', () => {
    expect(parseRanges('1-3, 5', 10)).toEqual([[1, 2, 3], [5]])
    expect(parseRanges('8-20', 10)).toEqual([[8, 9, 10]])
    expect(parseRanges('x, 0, 4-2', 10)).toEqual([])
  })
})

describe('downloaded file names', () => {
  it('keeps accents and strips forbidden characters', () => {
    expect(safeName('Été à Paris : "le" film ?')).toBe('Été à Paris le film')
  })
  it('falls back to plain letters', () => {
    expect(asciiName('Été à Paris — çà')).toBe('Ete a Paris ca')
  })
  it('never ends with a dot or space', () => {
    expect(safeName('titre... ')).toBe('titre')
  })
})

describe('shapes', () => {
  it('every polygon has at least 3 points in the unit box', () => {
    for (const [name, pts] of Object.entries(POLYGONS)) {
      expect(pts.length, name).toBeGreaterThanOrEqual(3)
      for (const [x, y] of pts) { expect(x).toBeGreaterThanOrEqual(-0.001); expect(x).toBeLessThanOrEqual(1.001); expect(y).toBeGreaterThanOrEqual(-0.001); expect(y).toBeLessThanOrEqual(1.001) }
    }
  })
})

describe('translations', () => {
  it('French and English have exactly the same keys', () => {
    const f = new Set(keys(fr)), e = new Set(keys(en))
    expect([...f].filter((k) => !e.has(k))).toEqual([])
    expect([...e].filter((k) => !f.has(k))).toEqual([])
  })
})

describe('tool registry', () => {
  it('has unique ids and routes, and every name/description is translated', () => {
    const tools = ToolRegistry.list()
    expect(new Set(tools.map((t) => t.id)).size).toBe(tools.length)
    expect(new Set(tools.map((t) => t.route)).size).toBe(tools.length)
    const fk = new Set(keys(fr))
    for (const t of tools) { expect(fk.has(t.nameKey), t.nameKey).toBe(true); expect(fk.has(t.descriptionKey), t.descriptionKey).toBe(true) }
  })
})

describe('project files', () => {
  it('always produces a clean .edavio filename without double extension', () => {
    expect(projectFilename('Mon rapport')).toBe('Mon rapport.edavio')
    expect(projectFilename('mon_projet.edavio')).toBe('mon_projet.edavio')
    expect(projectFilename('a:b/c*d')).toBe('a_b_c_d.edavio')
    expect(projectFilename('')).toBe('edavio.edavio')
  })
  it('serializes project blob as octet-stream so browsers do not append .json', () => {
    const b = projectBlob({ app: 'edavio', version: 1, kind: 'pdf', title: 'Test', savedAt: '2026-01-01', data: {} })
    expect(b.type).toBe('application/octet-stream')
  })
})
