import { describe, expect, it } from 'vitest'
import { dateToSerial, formatGeneral, formatValue, parseTyped, serialToDate } from '@/tools/spreadsheet/format'

describe('number formatting', () => {
  it('formats general numbers without noise', () => {
    expect(formatGeneral(0.1 + 0.2)).toMatch(/^0[.,]3$/)
    expect(formatGeneral(1234)).toBe('1234')
  })
  it('applies fixed decimals and percentages', () => {
    expect(formatValue(1234.5, '0.00').text).toMatch(/^1234[.,]50$/)
    expect(formatValue(0.256, '0%').text).toBe('26%')
  })
  it('round-trips dates through serial numbers', () => {
    const d = new Date(2024, 1, 29)
    expect(serialToDate(dateToSerial(d)).getUTCDate()).toBe(29)
  })
  it('recognises typed numbers and percentages', () => {
    expect(parseTyped('12')?.num).toBe(12)
    expect(parseTyped('50%')?.num).toBeCloseTo(0.5)
    expect(parseTyped('abc')).toBeNull()
  })
})
