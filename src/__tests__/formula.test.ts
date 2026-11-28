import { describe, expect, it } from 'vitest'
import { Calc, adjustFormula, canonicalizeFormula, isErr, literal, shiftFormula } from '@/tools/spreadsheet/formula'
import type { Workbook } from '@/tools/spreadsheet/model'

/** Builds a one-sheet workbook from rows of raw cell strings. */
function book(rows: string[][], name = 'Sheet1'): Workbook {
  const cells: Record<string, { v: string }> = {}
  rows.forEach((row, r) => row.forEach((v, c) => { if (v !== '') cells[`${r},${c}`] = { v } }))
  return { sheets: [{ name, cells }] } as unknown as Workbook
}
const calc = (rows: string[][]) => { const c = new Calc(book(rows)); return (r: number, col: number) => c.value(0, r, col) }

describe('formula engine', () => {
  it('computes arithmetic with precedence', () => {
    expect(calc([['=1+2*3']])(0, 0)).toBe(7)
    expect(calc([['=(1+2)*3']])(0, 0)).toBe(9)
    expect(calc([['=2^10']])(0, 0)).toBe(1024)
  })
  it('sums, averages and counts ranges', () => {
    const v = calc([['1', '2'], ['3', '4'], ['=SUM(A1:B2)', '=AVERAGE(A1:B2)'], ['=COUNT(A1:B2)', '=MAX(A1:B2)']])
    expect(v(2, 0)).toBe(10)
    expect(v(2, 1)).toBe(2.5)
    expect(v(3, 0)).toBe(4)
    expect(v(3, 1)).toBe(4)
  })
  it('supports IF and text functions', () => {
    const v = calc([['5', '=IF(A1>3,"big","small")', '=CONCATENATE("a","b")', '=UPPER("abc")']])
    expect(v(0, 1)).toBe('big')
    expect(v(0, 2)).toBe('ab')
    expect(v(0, 3)).toBe('ABC')
  })
  it('follows references between cells', () => {
    expect(calc([['2', '=A1*10', '=B1+1']])(0, 2)).toBe(21)
  })
  it('detects circular references and bad input', () => {
    const v = calc([['=B1', '=A1'], ['=1/0']])
    expect(isErr(v(0, 0))).toBe(true)
    expect(isErr(v(1, 0))).toBe(true)
  })
  it('SUMIFS filters rows', () => {
    const v = calc([['a', '1'], ['b', '2'], ['a', '3'], ['=SUMIFS(B1:B3,A1:A3,"a")']])
    expect(v(3, 0)).toBe(4)
  })
})

describe('formula rewriting', () => {
  it('shifts relative references only', () => {
    expect(shiftFormula('=A1+$B$2', 1, 1)).toBe('=B2+$B$2')
  })
  it('adjusts references after inserting and deleting rows', () => {
    expect(adjustFormula('=A3', 'S', 'S', 'row', 1, 1)).toBe('=A4')
    expect(adjustFormula('=A3', 'S', 'S', 'row', 0, -1)).toBe('=A2')
    expect(adjustFormula('=A1', 'S', 'S', 'row', 0, -1)).toBe('=#REF!')
  })
  it('translates French function names', () => {
    expect(canonicalizeFormula('=SOMME(A1:A3)')).toBe('=SUM(A1:A3)')
    expect(canonicalizeFormula('=SI(A1>1;"a";"b")'.replace(/;/g, ','))).toBe('=IF(A1>1,"a","b")')
  })
  it('parses literals', () => {
    expect(literal('42')).toBe(42)
    expect(literal('hello')).toBe('hello')
    expect(literal('TRUE')).toBe(true)
  })
})
