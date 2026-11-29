import type JSZip from 'jszip'
import { DEFAULT_COL_W, DEFAULT_ROW_H, colName, type ChartDef } from './model'
import type { ChartData } from './Charts'

export interface ChartPart { sheet: number; xml: string; def: ChartDef; colW: Record<number, number>; rowH: Record<number, number> }

const COLORS = ['2563EB', 'F97316', '16A34A', 'A855F7', 'EF4444', '0891B2', 'CA8A04', '64748B']
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const EMU = 9525

/** DrawingML chart with the data cached in the file (opens in Excel, LibreOffice and others). */
export function buildChartXml(def: ChartDef, data: ChartData, sheetName: string): string {
  const q = `'${sheetName.replace(/'/g, "''")}'`
  const { r1, c1, r2 } = def.range
  const start = data.start ?? r1
  const catRef = `${q}!$${colName(c1)}$${start + 1}:$${colName(c1)}$${r2 + 1}`
  const cat = `<c:cat><c:strRef><c:f>${esc(catRef)}</c:f><c:strCache><c:ptCount val="${data.labels.length}"/>${data.labels.map((l, i) => `<c:pt idx="${i}"><c:v>${esc(l)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`
  const pie = def.kind === 'pie'
  const series = (pie ? data.series.slice(0, 1) : data.series).map((s, i) => {
    const col = colName(s.col ?? c1 + 1 + i)
    const val = `<c:val><c:numRef><c:f>${esc(`${q}!$${col}$${start + 1}:$${col}$${r2 + 1}`)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${s.values.length}"/>${s.values.map((v, k) => `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:val>`
    const tx = `<c:tx><c:strRef><c:f>${esc(data.header ? `${q}!$${col}$${r1 + 1}` : '')}</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${esc(s.name)}</c:v></c:pt></c:strCache></c:strRef></c:tx>`
    const color = COLORS[i % COLORS.length]!
    let sp = `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr>`
    if (def.kind === 'line') sp = `<c:spPr><a:ln w="28575"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/></c:marker>`
    if (pie) sp = data.labels.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${COLORS[k % COLORS.length]}"/></a:solidFill></c:spPr></c:dPt>`).join('')
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${data.header ? tx : `<c:tx><c:v>${esc(s.name)}</c:v></c:tx>`}${sp}${cat}${val}${def.kind === 'line' ? '<c:smooth val="0"/>' : ''}</c:ser>`
  }).join('')
  const axes = '<c:axId val="111"/><c:axId val="222"/>'
  let plot: string
  if (pie) plot = `<c:pieChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/></c:pieChart>`
  else if (def.kind === 'line') plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/>${axes}</c:lineChart>`
  else plot = `<c:barChart><c:barDir val="${def.kind === 'bar' ? 'bar' : 'col'}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series}<c:gapWidth val="80"/>${axes}</c:barChart>`
  const catPos = def.kind === 'bar' ? 'l' : 'b', valPos = def.kind === 'bar' ? 'b' : 'l'
  const ax = pie ? '' : `<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${catPos}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${valPos}"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="D9D9D9"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="111"/><c:crosses val="autoZero"/></c:valAx>`
  const title = def.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${esc(def.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>'
  const legend = pie || data.series.length > 1 ? '<c:legend><c:legendPos val="r"/><c:overlay val="0"/></c:legend>' : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${title}<c:plotArea><c:layout/>${plot}${ax}</c:plotArea>${legend}<c:plotVisOnly val="1"/></c:chart></c:chartSpace>`
}

/** pixel offset -> (index, remainder in px) given custom sizes */
function locate(px: number, size: (i: number) => number) {
  let i = 0, rest = px
  while (rest >= size(i) && i < 20000) { rest -= size(i); i++ }
  return { i, off: rest }
}

/** Adds chart parts, drawings and relationships to an xlsx package written by ExcelJS. */
export async function injectCharts(zip: JSZip, parts: ChartPart[]): Promise<ArrayBuffer> {
  let ct = await zip.file('[Content_Types].xml')!.async('string')
  const bySheet = new Map<number, ChartPart[]>()
  for (const p of parts) bySheet.set(p.sheet, [...(bySheet.get(p.sheet) ?? []), p])
  // sheet files follow the workbook order: xl/worksheets/sheet{n}.xml (ExcelJS numbering)
  let chartNo = 0, drawNo = 0
  const add: string[] = []
  for (const [si, list] of bySheet) {
    const sheetPath = `xl/worksheets/sheet${si + 1}.xml`
    const sheetFile = zip.file(sheetPath)
    if (!sheetFile) continue
    drawNo++
    const anchors: string[] = [], rels: string[] = []
    list.forEach((p, k) => {
      chartNo++
      zip.file(`xl/charts/chart${chartNo}.xml`, p.xml)
      add.push(`<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`)
      rels.push(`<Relationship Id="rId${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${chartNo}.xml"/>`)
      const col = locate(p.def.x, (i) => p.colW[i] ?? DEFAULT_COL_W), row = locate(p.def.y, (i) => p.rowH[i] ?? DEFAULT_ROW_H)
      anchors.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${col.i}</xdr:col><xdr:colOff>${Math.round(col.off * EMU)}</xdr:colOff><xdr:row>${row.i}</xdr:row><xdr:rowOff>${Math.round(row.off * EMU)}</xdr:rowOff></xdr:from><xdr:ext cx="${Math.round(p.def.w * EMU)}" cy="${Math.round(p.def.h * EMU)}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${k + 2}" name="Chart ${k + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${k + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`)
    })
    zip.file(`xl/drawings/drawing${drawNo}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors.join('')}</xdr:wsDr>`)
    zip.file(`xl/drawings/_rels/drawing${drawNo}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`)
    add.push(`<Override PartName="/xl/drawings/drawing${drawNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`)
    // sheet relationships (may already exist)
    const relPath = `xl/worksheets/_rels/sheet${si + 1}.xml.rels`
    let rel = (await zip.file(relPath)?.async('string')) ?? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'
    const rid = `rIdDrw${drawNo}`
    rel = rel.replace('</Relationships>', `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawNo}.xml"/></Relationships>`)
    zip.file(relPath, rel)
    let sx = await sheetFile.async('string')
    if (!/xmlns:r=/.test(sx)) sx = sx.replace('<worksheet ', '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ')
    const tag = `<drawing r:id="${rid}"/>`
    // ExcelJS writes an empty <x14:id/> extension for data bars, which Excel would "repair": drop it
    sx = sx.replace(/<extLst><ext uri="\{B025F937[^>]*><x14:id\/><\/ext><\/extLst>/g, '')
    // <drawing> comes after pageMargins/pageSetup/headerFooter and before legacyDrawing, tableParts and extLst
    const from = Math.max(0, sx.indexOf('<pageMargins'))
    const tail = sx.slice(from)
    const m = tail.match(/<(legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)[ >/]/)
    sx = m ? sx.slice(0, from) + tail.replace(m[0], tag + m[0]) : sx.replace('</worksheet>', tag + '</worksheet>')
    zip.file(sheetPath, sx)
  }
  ct = ct.replace('</Types>', add.join('') + '</Types>')
  zip.file('[Content_Types].xml', ct)
  return zip.generateAsync({ type: 'arraybuffer' })
}
