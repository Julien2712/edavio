import * as XLSX from 'xlsx'
import { readText } from './text'

/** CSV/TSV as text cells: SheetJS would otherwise turn 007 into 7, 12,50 into 1250 and 03/04 into 4 March. */
export const parseCsv = (text: string, tsv = false): XLSX.WorkBook =>
  XLSX.read(text.replace(/^\ufeff/, ''), { type: 'string', raw: true, ...(tsv ? { FS: '\t' } : {}) } as XLSX.ParsingOptions)

/** Opens any spreadsheet file. With `typed`, CSV cells that are unmistakably numbers become numbers. */
export async function readWorkbook(file: File, typed = false): Promise<XLSX.WorkBook> {
  if (!/\.(csv|tsv)$/i.test(file.name)) return XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true })
  const book = parseCsv(await readText(file), /\.tsv$/i.test(file.name))
  if (typed) for (const name of book.SheetNames) for (const cell of Object.values(book.Sheets[name]!) as XLSX.CellObject[]) {
    if (cell?.t !== 's' || typeof cell.v !== 'string') continue
    // no leading zero (codes), at most 15 digits (card numbers, IDs)
    if (/^-?(0|[1-9]\d{0,14})([.,]\d+)?$/.test(cell.v)) { cell.t = 'n'; cell.v = Number(cell.v.replace(',', '.')); delete cell.w }
  }
  return book
}
