import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { exportXlsx } from '@/tools/spreadsheet/xlsxIO'
import { newSheet, type Workbook } from '@/tools/spreadsheet/model'

describe('xlsx export', () => {
  it('writes charts and conditional formats', async () => {
    const sh = newSheet('Data')
    const rows = [['Mois', 'Ventes', 'Coûts'], ['Jan', '10', '4'], ['Fév', '14', '6'], ['Mar', '9', '5']]
    rows.forEach((r, i) => r.forEach((v, j) => (sh.cells[`${i},${j}`] = { v })))
    sh.charts = [{ id: 'c1', kind: 'column', range: { r1: 0, c1: 0, r2: 3, c2: 2 }, title: 'Ventes', x: 300, y: 40, w: 420, h: 260 }]
    sh.rules = [{ id: 'r1', range: { r1: 1, c1: 1, r2: 3, c2: 1 }, type: 'bar', bg: '#60a5fa' }, { id: 'r2', range: { r1: 1, c1: 2, r2: 3, c2: 2 }, type: 'dup', bg: '#fecaca' }]
    const wb: Workbook = { title: 't', sheets: [sh] }
    const blob = await exportXlsx(wb)
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    expect(zip.file('xl/charts/chart1.xml')).toBeTruthy()
    expect(await zip.file('xl/worksheets/sheet1.xml')!.async('string')).toContain('<drawing r:id=')
    expect(await zip.file('[Content_Types].xml')!.async('string')).toContain('drawingml.chart+xml')
    if (process.env.XLSX_OUT) (await import('node:fs')).writeFileSync(process.env.XLSX_OUT, Buffer.from(await blob.arrayBuffer()))
  })
})
