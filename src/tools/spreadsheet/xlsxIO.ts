import type ExcelJS from 'exceljs'
import { Calc, FErr, canonicalizeFormula, rewriteRefs, type V } from './formula'
import { DEFAULT_COL_W, DEFAULT_ROW_H, colName, key, newSheet, type Border, type BorderStyle, type Cell, type CellStyle, type CondRule, type Range, type Sheet, type Workbook } from './model'
import { dateToSerial, parseTyped } from './format'
import { interpretInput } from './ops'
import { parseCsv } from '../shared/sheets'
import { readText } from '../shared/text'
import JSZip from 'jszip'
import { buildChartData } from './Charts'
import { buildChartXml, injectCharts, type ChartPart } from './xlsxCharts'

const THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '0563C1', '954F72']

function tint(hex: string, t: number): string {
  const n = parseInt(hex, 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(t < 0 ? c * (1 + t) : c + (255 - c) * t))
  return ch.map((c) => c.toString(16).padStart(2, '0')).join('')
}

function colorOf(c: (Partial<ExcelJS.Color> & { tint?: number }) | undefined): string | undefined {
  if (!c) return undefined
  if (c.argb) return '#' + c.argb.slice(-6).toLowerCase()
  if (c.theme !== undefined) {
    const base = THEME[c.theme] ?? '000000'
    return '#' + (c.tint ? tint(base, c.tint) : base).toLowerCase()
  }
  return undefined
}

const BORDER_STYLES: Record<string, BorderStyle> = { thin: 'thin', hair: 'thin', medium: 'medium', thick: 'thick', dashed: 'dashed', mediumDashed: 'dashed', dotted: 'dotted', double: 'double' }

function borderOf(b: Partial<ExcelJS.Border> | undefined): Border | undefined {
  if (!b?.style) return undefined
  return { style: BORDER_STYLES[b.style] ?? 'thin', color: colorOf(b.color) ?? '#000000' }
}

const parseAddr = (a: string) => {
  const m = a.match(/^([A-Z]+)(\d+)$/)!
  let c = 0
  for (const ch of m[1]!) c = c * 26 + ch.charCodeAt(0) - 64
  return { r: parseInt(m[2]!, 10) - 1, c: c - 1 }
}

function rangeOfAddr(a: string): Range {
  const [x, y = x] = a.split(':')
  const p = parseAddr(x!), q = parseAddr(y!)
  return { r1: Math.min(p.r, q.r), c1: Math.min(p.c, q.c), r2: Math.max(p.r, q.r), c2: Math.max(p.c, q.c) }
}

/** `formula`: resolved by ExcelJS, which translates the formulas Excel shares between filled-down cells. */
function cellText(v: ExcelJS.CellValue, formula?: string): { raw: string; date?: boolean } {
  if (v === null || v === undefined) return { raw: '' }
  if (typeof v === 'number') return { raw: String(v) }
  if (typeof v === 'boolean') return { raw: v ? 'TRUE' : 'FALSE' }
  if (typeof v === 'string') return { raw: /^[=']|^[-+]?\d+(\.\d+)?$/.test(v) || v.toUpperCase() === 'TRUE' || v.toUpperCase() === 'FALSE' ? "'" + v : v }
  if (v instanceof Date) return { raw: String(dateToSerial(new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate(), v.getUTCHours(), v.getUTCMinutes(), v.getUTCSeconds()))), date: true }
  const o = v as unknown as Record<string, unknown>
  if (('formula' in o || 'sharedFormula' in o) && formula) return { raw: '=' + formula.replace(/_xl(?:fn|ws)\./g, '') }
  if ('richText' in o) return { raw: (o.richText as { text: string }[]).map((t) => t.text).join('') }
  if ('text' in o) return cellText(o.text as ExcelJS.CellValue) // hyperlink
  if ('error' in o) return { raw: String(o.error) }
  return { raw: '' }
}

export async function importXlsx(buffer: ArrayBuffer, title: string): Promise<Workbook> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  const sheets: Sheet[] = []
  wb.eachSheet((ws) => {
    const sh = newSheet(ws.name, Math.max(100, ws.rowCount + 20), Math.max(26, ws.columnCount + 5))
    sh.showGrid = ws.views?.[0]?.showGridLines !== false
    ws.eachRow({ includeEmpty: false }, (row, rn) => {
      if (row.height) sh.rowH[rn - 1] = Math.round((row.height * 96) / 72)
      if (row.hidden) sh.hiddenRows.push(rn - 1)
      row.eachCell({ includeEmpty: true }, (cell, cn) => {
        if (cell.isMerged && cell.master !== cell) return
        const { raw, date } = cellText(cell.value, cell.formula)
        const style: CellStyle = {}
        const f = cell.font
        if (f) {
          if (f.bold) style.bold = true
          if (f.italic) style.italic = true
          if (f.underline) style.underline = true
          if (f.strike) style.strike = true
          if (f.name && f.name !== 'Calibri') style.font = f.name
          if (f.size && f.size !== 11) style.size = f.size
          const col = colorOf(f.color)
          if (col && col !== '#000000') style.color = col
        }
        const fill = cell.fill
        if (fill && fill.type === 'pattern' && fill.pattern === 'solid') {
          const bg = colorOf(fill.fgColor)
          if (bg && bg !== '#ffffff') style.bg = bg
        }
        const al = cell.alignment
        if (al) {
          if (al.horizontal === 'left' || al.horizontal === 'center' || al.horizontal === 'right') style.h = al.horizontal
          if (al.vertical === 'top' || al.vertical === 'middle' || al.vertical === 'bottom') style.v = al.vertical
          if (al.wrapText) style.wrap = true
          if (al.indent) style.indent = al.indent
        }
        const bd = cell.border
        if (bd) {
          style.bt = borderOf(bd.top); style.br = borderOf(bd.right); style.bb = borderOf(bd.bottom); style.bl = borderOf(bd.left)
        }
        if (cell.numFmt && cell.numFmt !== 'General') style.fmt = cell.numFmt
        else if (date) style.fmt = 'dd/mm/yyyy'
        for (const k of Object.keys(style) as (keyof CellStyle)[]) if (style[k] === undefined) delete style[k]
        if (raw === '' && !Object.keys(style).length) return
        const c: Cell = { v: raw }
        if (Object.keys(style).length) c.s = style
        sh.cells[key(rn - 1, cn - 1)] = c
        const dv = cell.dataValidation as { type?: string; formulae?: string[]; operator?: string } | undefined
        if (dv?.type === 'list' && dv.formulae?.[0]?.startsWith('"')) {
          sh.validations = [...(sh.validations ?? []), { range: { r1: rn - 1, c1: cn - 1, r2: rn - 1, c2: cn - 1 }, type: 'list', items: dv.formulae[0].replace(/^"|"$/g, '').split(',') }]
        }
      })
    })
    ws.columns?.forEach((col, i) => {
      if (col?.width) sh.colW[i] = Math.round(col.width * 7 + 5)
      if (col?.hidden) sh.hiddenCols.push(i)
    })
    for (const m of ws.model.merges ?? []) sh.merges.push(rangeOfAddr(m))
    const v = ws.views?.[0] as { state?: string; xSplit?: number; ySplit?: number } | undefined
    if (v?.state === 'frozen') { sh.freezeC = v.xSplit ?? 0; sh.freezeR = v.ySplit ?? 0 }
    // conditional formatting (simple rules)
    const cfs = (ws as unknown as { conditionalFormattings?: { ref: string; rules: { type: string; operator?: string; formulae?: string[]; text?: string; style?: { fill?: { bgColor?: ExcelJS.Color; fgColor?: ExcelJS.Color }; font?: { color?: ExcelJS.Color; bold?: boolean } } }[] }[] }).conditionalFormattings ?? []
    for (const cf of cfs) for (const rule of cf.rules) {
      const range = rangeOfAddr(cf.ref.split(' ')[0]!)
      const bg = colorOf(rule.style?.fill?.bgColor ?? rule.style?.fill?.fgColor)
      const color = colorOf(rule.style?.font?.color)
      const base = { id: Math.random().toString(36).slice(2, 8), range, bg, color, bold: rule.style?.font?.bold }
      const a = rule.formulae?.[0]
      const typeMap: Record<string, CondRule['type']> = { greaterThan: 'gt', lessThan: 'lt', equal: 'eq', notEqual: 'neq', between: 'between' }
      if (rule.type === 'cellIs' && rule.operator && typeMap[rule.operator]) sh.rules.push({ ...base, type: typeMap[rule.operator]!, a: operandIn(a), b: operandIn(rule.formulae?.[1]) })
      else if (rule.type === 'containsText') sh.rules.push({ ...base, type: 'contains', a: rule.text })
    }
    sheets.push(sh)
  })
  return { title, sheets: sheets.length ? sheets : [newSheet('Feuil1')] }
}

/** CSV/TSV: encoding detected, numbers and dates read the way they are typed in the app (12,50 – 31/12/2025). */
async function importCsv(file: File, title: string): Promise<Workbook> {
  const XLSX = await import('xlsx')
  const book = parseCsv(await readText(file), /\.tsv$/i.test(file.name))
  const rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]!]!, { header: 1, raw: true, defval: '' }) as unknown[][]
  const sh = newSheet(title.replace(/[\\/?*[\]:]|^'+|'+$/g, '').slice(0, 31) || 'Feuil1', Math.max(100, rows.length + 20), Math.max(26, rows.reduce((a, r) => Math.max(a, r.length), 0) + 5))
  rows.forEach((row, r) => row.forEach((v, c) => {
    const text = String(v ?? '')
    if (!text) return
    // codes such as 00123 and long IDs would lose digits as numbers; 1,234.50 is the English notation
    const en = /^-?\d{1,3}(,\d{3})+\.\d+$/.test(text)
    const { raw, fmt } = /^[+-]?0\d|^\d{16,}$/.test(text) || /^=/.test(text) ? { raw: "'" + text, fmt: undefined } : interpretInput(en ? text.replace(/,/g, '') : text)
    sh.cells[key(r, c)] = fmt ? { v: raw, s: { fmt } } : { v: raw }
  }))
  return { title, sheets: [sh] }
}

export async function importOther(buffer: ArrayBuffer, title: string): Promise<Workbook> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const sheets: Sheet[] = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name]!
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }) as unknown[][]
    const sh = newSheet(name.slice(0, 31), Math.max(100, aoa.length + 20), Math.max(26, aoa.reduce((a, r) => Math.max(a, r.length), 0) + 5))
    aoa.forEach((row, r) => row.forEach((v, c) => {
      if (v === '' || v === null || v === undefined) return
      let raw: string, fmt: string | undefined
      if (v instanceof Date) { raw = String(dateToSerial(new Date(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes()))); fmt = 'dd/mm/yyyy' }
      else if (typeof v === 'number') raw = String(v)
      else if (typeof v === 'boolean') raw = v ? 'TRUE' : 'FALSE'
      else { const s = String(v); raw = /^[=']/.test(s) || /^[-+]?\d+(\.\d+)?$/.test(s) ? "'" + s : s }
      sh.cells[key(r, c)] = fmt ? { v: raw, s: { fmt } } : { v: raw }
    }))
    return sh
  })
  return { title, sheets: sheets.length ? sheets : [newSheet('Feuil1')] }
}

export async function importSpreadsheet(file: File): Promise<Workbook> {
  const title = file.name.replace(/\.[^.]+$/, '')
  if (/\.(csv|tsv)$/i.test(file.name)) return importCsv(file, title)
  const buffer = await file.arrayBuffer()
  if (/\.xlsx$|\.xlsm$/i.test(file.name)) return importXlsx(buffer, title)
  return importOther(buffer, title)
}

// ── Export ───────────────────────────────────────────────────────────────────

const argb = (c: string | undefined) => (c ? 'FF' + c.replace('#', '').toUpperCase() : undefined)

/** Functions Excel stores with a prefix because they are newer than the file format. */
const NEWER = /\b(XLOOKUP|TEXTJOIN|IFS|SWITCH|CONCAT|XOR|IFNA|MAXIFS|MINIFS|ISOWEEKNUM|DAYS|UNICODE)(?=\()/g

/** Formula as Excel stores it: English names, commas, TRUE/FALSE. */
export function toExcelFormula(f: string): string {
  return canonicalizeFormula(f).slice(1).replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'|[^"']+/g, (part) => (/^["']/.test(part) ? part
    : part.replace(/;/g, ',').replace(/(?<![\p{L}\p{N}_.!])VRAI(?![\p{L}\p{N}_.!(])/giu, 'TRUE').replace(/(?<![\p{L}\p{N}_.!])FAUX(?![\p{L}\p{N}_.!(])/giu, 'FALSE').replace(NEWER, '_xlfn.$1')))
}

/** Operand of a conditional format, as a formula: 10,5 → 10.5, oui → "oui". */
function operandOut(v: string | undefined): string {
  const s = (v ?? '').trim()
  if (s[0] === '=') return toExcelFormula(s)
  const t = parseTyped(s)
  return t ? String(t.num) : `"${s.replace(/"/g, '""')}"`
}
const operandIn = (v: string | undefined) => { const s = v === undefined ? undefined : String(v); return s && /^".*"$/s.test(s) ? s.slice(1, -1).replace(/""/g, '"') : s && !/^-?[\d.]+$/.test(s) ? '=' + s : s }

export async function exportXlsx(wb: Workbook): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default
  const calc = new Calc(wb)
  const out = new ExcelJS.Workbook()
  out.creator = 'Edavio'
  wb.sheets.forEach((sh, si) => {
    const ws = out.addWorksheet(sh.name.slice(0, 31), { views: [{ showGridLines: sh.showGrid, state: sh.freezeR || sh.freezeC ? 'frozen' : 'normal', xSplit: sh.freezeC, ySplit: sh.freezeR } as ExcelJS.WorksheetView] })
    for (const [k, v] of Object.entries(sh.colW)) ws.getColumn(Number(k) + 1).width = Math.max(1, (v - 5) / 7)
    sh.hiddenCols.forEach((c) => (ws.getColumn(c + 1).hidden = true))
    for (const [k, v] of Object.entries(sh.rowH)) ws.getRow(Number(k) + 1).height = (v * 72) / 96
    sh.hiddenRows.forEach((r) => (ws.getRow(r + 1).hidden = true))
    for (const v of sh.validations ?? []) {
      for (let r = v.range.r1; r <= v.range.r2; r++) for (let c = v.range.c1; c <= v.range.c2; c++) {
        ws.getCell(r + 1, c + 1).dataValidation = v.type === 'list'
          ? { type: 'list', allowBlank: true, formulae: [`"${(v.items ?? []).join(',')}"`] }
          : { type: v.type, operator: 'between', allowBlank: true, formulae: [v.min ?? -1e15, v.max ?? 1e15] } as ExcelJS.DataValidation
      }
    }
    for (const [k, cell] of Object.entries(sh.cells)) {
      const [r, c] = k.split(',').map(Number) as [number, number]
      const x = ws.getCell(r + 1, c + 1)
      const raw = cell.v
      if (raw !== '') {
        if (raw[0] === '=') {
          const res = calc.value(si, r, c)
          x.value = { formula: toExcelFormula(raw), result: res instanceof FErr ? ({ error: res.code } as unknown as ExcelJS.CellErrorValue) : (res as number | string | boolean | undefined) ?? undefined } as ExcelJS.CellFormulaValue
        } else if (raw[0] === "'") x.value = raw.slice(1)
        else if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(raw)) x.value = parseFloat(raw)
        else if (raw.toUpperCase() === 'TRUE' || raw.toUpperCase() === 'FALSE') x.value = raw.toUpperCase() === 'TRUE'
        else x.value = raw
      }
      const s = cell.s
      if (!s) continue
      x.font = { name: s.font ?? 'Calibri', size: s.size ?? 11, bold: s.bold, italic: s.italic, underline: s.underline, strike: s.strike, color: s.color ? { argb: argb(s.color)! } : undefined }
      if (s.bg) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(s.bg)! } }
      x.alignment = { horizontal: s.h && s.h !== 'general' ? s.h : undefined, vertical: s.v, wrapText: s.wrap, indent: s.indent }
      const bd = (b: Border | undefined) => (b ? { style: b.style as ExcelJS.BorderStyle, color: { argb: argb(b.color)! } } : undefined)
      if (s.bt || s.br || s.bb || s.bl) x.border = { top: bd(s.bt), right: bd(s.br), bottom: bd(s.bb), left: bd(s.bl) }
      if (s.fmt && s.fmt !== 'General') x.numFmt = s.fmt
    }
    for (const m of sh.merges) ws.mergeCells(m.r1 + 1, m.c1 + 1, m.r2 + 1, m.c2 + 1)
    const ref = (r: Range) => `${colName(r.c1)}${r.r1 + 1}:${colName(r.c2)}${r.r2 + 1}`
    for (const rule of sh.rules) {
      const style = { fill: rule.bg ? ({ type: 'pattern', pattern: 'solid', bgColor: { argb: argb(rule.bg)! }, fgColor: { argb: argb(rule.bg)! } } as ExcelJS.FillPattern) : undefined, font: { color: rule.color ? { argb: argb(rule.color)! } : undefined, bold: rule.bold } }
      const ops: Partial<Record<CondRule['type'], ExcelJS.CellIsRuleType['operator'] | string>> = { gt: 'greaterThan', lt: 'lessThan', eq: 'equal', neq: 'notEqual' as ExcelJS.CellIsRuleType['operator'], between: 'between' }
      const op = ops[rule.type]
      if (op) ws.addConditionalFormatting({ ref: ref(rule.range), rules: [{ type: 'cellIs', operator: op as ExcelJS.CellIsRuleType['operator'], formulae: rule.type === 'between' ? [operandOut(rule.a), operandOut(rule.b)] : [operandOut(rule.a)], style, priority: 1 } as ExcelJS.CellIsRuleType] })
      else if (rule.type === 'blank') ws.addConditionalFormatting({ ref: ref(rule.range), rules: [{ type: 'containsBlanks', style, priority: 1 } as unknown as ExcelJS.ConditionalFormattingRule] })
      else if (rule.type === 'dup') ws.addConditionalFormatting({ ref: ref(rule.range), rules: [{ type: 'expression', formulae: [`COUNTIF($${colName(rule.range.c1)}$${rule.range.r1 + 1}:$${colName(rule.range.c2)}$${rule.range.r2 + 1},${colName(rule.range.c1)}${rule.range.r1 + 1})>1`], style, priority: 1 } as unknown as ExcelJS.ConditionalFormattingRule] })
      else if (rule.type === 'scale') ws.addConditionalFormatting({ ref: ref(rule.range), rules: [{ type: 'colorScale', cfvo: [{ type: 'min' }, { type: 'max' }], color: [{ argb: 'FFFFFFFF' }, { argb: argb(rule.bg ?? '#22c55e')! }], priority: 1 } as unknown as ExcelJS.ConditionalFormattingRule] })
      else if (rule.type === 'bar') ws.addConditionalFormatting({ ref: ref(rule.range), rules: [{ type: 'dataBar', cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: argb(rule.bg ?? '#60a5fa')! }, gradient: true, priority: 1 } as unknown as ExcelJS.ConditionalFormattingRule] })
      else if (rule.type === 'contains') ws.addConditionalFormatting({ ref: ref(rule.range), rules: [{ type: 'containsText', operator: 'containsText', text: rule.a ?? '', style, priority: 1 } as ExcelJS.ContainsTextRuleType] })
    }
  })
  let buf = (await out.xlsx.writeBuffer()) as ArrayBuffer
  // ExcelJS cannot write charts: add them to the package afterwards
  const parts: ChartPart[] = []
  wb.sheets.forEach((sh, si) => (sh.charts ?? []).forEach((def) => {
    const data = buildChartData(def, (r, c) => calc.value(si, r, c))
    if (data.series.length) parts.push({ sheet: si, xml: buildChartXml(def, data, sh.name.slice(0, 31)), def, colW: sh.colW, rowH: sh.rowH })
  }))
  if (parts.length) buf = await injectCharts(await JSZip.loadAsync(buf), parts)
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

export function exportCsv(sheet: Sheet, wb: Workbook, si: number, display: (v: V, fmt?: string) => string, delimiter = ';'): Blob {
  const calc = new Calc(wb)
  let maxR = 0, maxC = 0
  for (const k of Object.keys(sheet.cells)) {
    const [r, c] = k.split(',').map(Number) as [number, number]
    maxR = Math.max(maxR, r + 1); maxC = Math.max(maxC, c + 1)
  }
  const lines: string[] = []
  for (let r = 0; r < maxR; r++) {
    const row: string[] = []
    for (let c = 0; c < maxC; c++) {
      const t = display(calc.value(si, r, c), sheet.cells[key(r, c)]?.s?.fmt)
      row.push(/[";\n,]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t)
    }
    lines.push(row.join(delimiter))
  }
  return new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
}

void DEFAULT_COL_W; void DEFAULT_ROW_H; void rewriteRefs
