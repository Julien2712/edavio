import { beforeAll, describe, expect, it } from 'vitest'
import i18n from '@/core/i18n'
import { Calc, adjustFormula, isErr, renameSheetRefs, shiftFormula } from '@/tools/spreadsheet/formula'
import { formatValue } from '@/tools/spreadsheet/format'
import { fillSeries, interpretInput, restructure } from '@/tools/spreadsheet/ops'
import { newSheet, type Workbook } from '@/tools/spreadsheet/model'
import { exportXlsx, importSpreadsheet, toExcelFormula } from '@/tools/spreadsheet/xlsxIO'

beforeAll(async () => { await i18n.changeLanguage('fr') })

function sheet(name: string, rows: string[][]) {
  const s = newSheet(name)
  rows.forEach((row, r) => row.forEach((v, c) => { if (v !== '') s.cells[`${r},${c}`] = { v } }))
  return s
}
const book = (...sheets: ReturnType<typeof sheet>[]): Workbook => ({ title: 't', sheets })
const one = (f: string, rows: string[][] = []) => new Calc(book(sheet('S', [...rows, [f]]))).value(0, rows.length, 0)

describe('formulas', () => {
  it('follows very long chains of references, whatever the evaluation order', () => {
    const rows = Array.from({ length: 6000 }, (_, i) => [i ? `=A${i}+1` : '1'])
    expect(new Calc(book(sheet('S', rows))).value(0, 5999, 0)).toBe(6000)
    const loop = Array.from({ length: 400 }, (_, i) => [`=A${i + 1 === 400 ? 1 : i + 2}`])
    expect(isErr(new Calc(book(sheet('S', loop))).value(0, 0, 0))).toBe(true)
  })
  it('matches Excel on the cases that used to be wrong', () => {
    expect(one('=LEFT(A1,3)', [['123456789012']])).toBe('123')
    expect(one('=SUM(A3:A1)', [['1'], ['2'], ['3']])).toBe(6)
    expect(one('=EDATE(DATE(2025,1,31),1)')).toBe(one('=DATE(2025,2,28)'))
    expect(one('=MATCH(3,A1:A4,-1)', [['5'], ['4'], ['3'], ['2']])).toBe(3)
    expect(one('=0.1+0.2=0.3')).toBe(true)
    expect((one('=#REF!+1') as unknown as { code: string }).code).toBe('#REF!')
    expect(one('=SI.NON.DISP(NA();7)')).toBe(7)
    expect(one('=FIN.MOIS(DATE(2024;2;3);0)')).toBe(one('=DATE(2024,2,29)'))
    expect(one('=SOUS.TOTAL(9;A1:A2)', [['1'], ['2']])).toBe(3)
    expect(one('=SUM(OFFSET(A1,1,0,2,1))+INDIRECT("A1")', [['1'], ['2'], ['3']])).toBe(6)
    expect(one('=TIME(12,0,0)')).toBe(0.5)
    expect(one('=ISOWEEKNUM(DATE(2024,12,30))')).toBe(1)
    expect(one('=NETWORKDAYS(DATE(2024,12,23),DATE(2024,12,29))')).toBe(5)
  })
  it('accepts accented sheet names, and follows a rename', () => {
    const wb = book(sheet('S', [['=Données!A1', "='L''été'!A1"]]), sheet('Données', [['4']]), sheet("L'été", [['5']]))
    expect(new Calc(wb).value(0, 0, 0)).toBe(4)
    expect(new Calc(wb).value(0, 0, 1)).toBe(5)
    expect(renameSheetRefs('=Sheet1!A1+"Sheet1!"+\'sheet1\'!B2', 'Sheet1', "L'été")).toBe("='L''été'!A1+\"Sheet1!\"+'L''été'!B2")
  })
  it('moves whole columns and rows, and drops a range once all of it is deleted', () => {
    expect(shiftFormula('=SUM(B:B)+SUM(3:$3)', 1, 1)).toBe('=SUM(C:C)+SUM(4:$3)')
    expect(adjustFormula('=SUM(B:B)', 'S', 'S', 'col', 0, 1)).toBe('=SUM(C:C)')
    expect(adjustFormula('=SUM(B:B)', 'S', 'S', 'row', 0, 1)).toBe('=SUM(B:B)')
    expect(adjustFormula('=SUM(A3:A4)', 'S', 'S', 'row', 2, -2)).toBe('=SUM(#REF!)')
    expect(adjustFormula('=SUM(A3:A6)', 'S', 'S', 'row', 3, -1)).toBe('=SUM(A3:A5)')
  })
  it('writes formulas Excel can read', () => {
    expect(toExcelFormula('=SI(VRAI;"a;b";SOMME(A1;B1))')).toBe('IF(TRUE,"a;b",SUM(A1,B1))')
    expect(toExcelFormula('=RECHERCHEX(1;A:A;B:B)')).toBe('_xlfn.XLOOKUP(1,A:A,B:B)')
  })
})

describe('formats and input', () => {
  it('handles accounting, currency tags and durations', () => {
    expect(formatValue(1234.5, '_-* #,##0.00 "€"_-').text.trim()).toMatch(/^1.234,50 €$/)
    expect(formatValue(5, '#,##0.00 [$€-40C]').text).toBe('5,00 €')
    expect(formatValue(1.5, '[h]:mm').text).toBe('36:00')
  })
  it('keeps text cells as typed', () => { expect(interpretInput('00123', '@').raw).toBe("'00123") })
  it('Ctrl+D copies instead of counting', () => {
    const s = fillSeries(sheet('S', [['5']]), { r1: 0, c1: 0, r2: 0, c2: 0 }, { r1: 0, c1: 0, r2: 2, c2: 0 }, true)
    expect(s.cells['2,0']!.v).toBe('5')
  })
  it('moves filters, validations and charts with the rows', () => {
    const s = { ...sheet('S', [['a']]), filter: { range: { r1: 0, c1: 0, r2: 5, c2: 1 }, allowed: { 1: ['x'] } }, validations: [{ range: { r1: 2, c1: 0, r2: 2, c2: 0 }, type: 'whole' as const }] }
    const out = restructure(book(s), 0, 'row', 0, 2).sheets[0]!
    expect(out.filter!.range.r1).toBe(2)
    expect(out.validations![0]!.range.r1).toBe(4)
    expect(restructure(book(s), 0, 'col', 0, 1).sheets[0]!.filter!.allowed).toEqual({ 2: ['x'] })
  })
})

describe('files', () => {
  it('reads French CSV files, UTF-8 or Windows-1252', async () => {
    const text = 'Ville;Prix;Date;Code\nOrléans;1234,5;25/12/2025;00123\n'
    for (const bytes of [new TextEncoder().encode(text), Uint8Array.from(text, (c) => c.charCodeAt(0))]) {
      const s = (await importSpreadsheet(new File([bytes], 'a.csv'))).sheets[0]!
      expect(s.cells['1,0']!.v).toBe('Orléans')
      expect(s.cells['1,1']!.v).toBe('1234.5')
      expect(s.cells['1,2']).toEqual({ v: '46016', s: { fmt: 'dd/mm/yyyy' } })
      expect(s.cells['1,3']!.v).toBe("'00123")
    }
  })
  it('round-trips formulas, rules and shared formulas through .xlsx', async () => {
    const s = sheet('Été', [['1', '=SI(A1>0;"oui";"non")'], ['2', '=XLOOKUP(2,A1:A2,A1:A2)']])
    s.rules = [{ id: 'r', range: { r1: 0, c1: 0, r2: 1, c2: 0 }, type: 'gt', a: '10,5', bg: '#ff0000' }, { id: 'q', range: { r1: 0, c1: 1, r2: 1, c2: 1 }, type: 'eq', a: 'oui', bg: '#00ff00' }]
    const back = (await importSpreadsheet(new File([await exportXlsx(book(s))], 'a.xlsx'))).sheets[0]!
    expect(back.name).toBe('Été')
    expect(back.cells['0,1']!.v).toBe('=IF(A1>0,"oui","non")')
    expect(back.cells['1,1']!.v).toBe('=XLOOKUP(2,A1:A2,A1:A2)')
    expect(back.rules.map((r) => r.a)).toEqual(['10.5', 'oui'])
    const ExcelJS = (await import('exceljs')).default
    const w = new ExcelJS.Workbook(); const ws = w.addWorksheet('S')
    ws.fillFormula('B1:B3', 'A1*2', [2, 4, 6])
    const shared = (await importSpreadsheet(new File([(await w.xlsx.writeBuffer()) as ArrayBuffer], 'a.xlsx'))).sheets[0]!
    expect(shared.cells['2,1']!.v).toBe('=A3*2')
  })
})
