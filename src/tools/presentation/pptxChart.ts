/** Charts of a PPTX are drawn to an image (the slide model has no native chart element). */

export interface ParsedChart {
  kind: 'column' | 'bar' | 'line' | 'pie'
  title: string
  labels: string[]
  series: { name: string; values: number[]; color?: string }[]
}

const COLORS = ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47', '#264478', '#9e480e']

const d = (n: Element | null | undefined, name: string): Element | null => (n ? ([...n.getElementsByTagName('*')].find((x) => x.localName === name) ?? null) : null)
const all = (n: Element | null | undefined, name: string): Element[] => (n ? [...n.getElementsByTagName('*')].filter((x) => x.localName === name) : [])
const child = (n: Element | null | undefined, name: string): Element | null => (n ? ([...n.children].find((x) => x.localName === name) ?? null) : null)
const cache = (ref: Element | null): string[] => {
  const pts = all(ref, 'pt').sort((a, b) => Number(a.getAttribute('idx')) - Number(b.getAttribute('idx')))
  return pts.map((p) => d(p, 'v')?.textContent ?? '')
}

export function parseChart(root: Element): ParsedChart | null {
  const plot = d(root, 'plotArea')
  if (!plot) return null
  const node = [...plot.children].find((c) => /Chart$/.test(c.localName) && c.localName !== 'dateAx')
  if (!node) return null
  const t = node.localName
  let kind: ParsedChart['kind'] = 'column'
  if (t === 'barChart') kind = d(node, 'barDir')?.getAttribute('val') === 'bar' ? 'bar' : 'column'
  else if (t === 'pieChart' || t === 'doughnutChart') kind = 'pie'
  else if (t === 'lineChart' || t === 'areaChart' || t === 'scatterChart' || t === 'radarChart') kind = 'line'
  const sers = all(node, 'ser')
  if (!sers.length) return null
  const labels = cache(d(sers[0]!, 'cat') ?? d(sers[0]!, 'xVal'))
  const series = sers.map((s, i) => {
    const clr = d(child(s, 'spPr'), 'srgbClr')?.getAttribute('val')
    return { name: cache(child(s, 'tx'))[0] ?? `S${i + 1}`, values: cache(d(s, 'val') ?? d(s, 'yVal')).map((v) => Number(v) || 0), color: clr ? `#${clr}` : undefined }
  })
  const title = all(child(child(root, 'chart'), 'title'), 't').map((x) => x.textContent).join('')
  if (!labels.length) labels.push(...series[0]!.values.map((_, i) => String(i + 1)))
  return { kind, title, labels, series }
}

/** PNG data URL of the chart at the given size (CSS px, drawn at 2x). */
export function renderChart(c: ParsedChart, w: number, h: number): string {
  const S = 2
  const cv = document.createElement('canvas'); cv.width = Math.max(40, Math.round(w * S)); cv.height = Math.max(40, Math.round(h * S))
  const g = cv.getContext('2d')!
  g.scale(S, S)
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h)
  g.font = '12px Calibri, Carlito, Arial, sans-serif'; g.textBaseline = 'middle'
  const col = (i: number) => c.series[i]?.color ?? COLORS[i % COLORS.length]!
  let top = 8
  if (c.title) { g.fillStyle = '#222'; g.font = 'bold 15px Calibri, Carlito, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(c.title, w / 2, 16); top = 32 }
  g.font = '12px Calibri, Carlito, Arial, sans-serif'
  const legendItems = c.kind === 'pie' ? c.labels : c.series.length > 1 ? c.series.map((s) => s.name) : []
  const legendH = legendItems.length ? 22 : 0
  const bottom = h - legendH - 6
  if (c.kind === 'pie') {
    const vals = (c.series[0]?.values ?? []).map((v) => Math.max(0, v)); const tot = vals.reduce((a, b) => a + b, 0) || 1
    const cx = w / 2, cy = (top + bottom) / 2, r = Math.max(10, Math.min(w, bottom - top) / 2 - 6)
    let a0 = -Math.PI / 2
    vals.forEach((v, i) => { const a1 = a0 + (v / tot) * Math.PI * 2; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, a0, a1); g.closePath(); g.fillStyle = COLORS[i % COLORS.length]!; g.fill(); g.strokeStyle = '#fff'; g.stroke(); a0 = a1 })
  } else {
    const left = 44, right = w - 10
    const all = c.series.flatMap((s) => s.values)
    const max = Math.max(0, ...all), min = Math.min(0, ...all), span = max - min || 1
    const horizontal = c.kind === 'bar'
    const pw = right - left, ph = bottom - top - 18
    const px = (v: number) => (horizontal ? left + ((v - min) / span) * pw : 0)
    const py = (v: number) => (horizontal ? 0 : top + ph - ((v - min) / span) * ph)
    // grid + value axis
    g.textAlign = horizontal ? 'center' : 'right'
    for (let k = 0; k <= 4; k++) {
      const v = min + (span * k) / 4
      g.strokeStyle = '#e5e5e5'; g.beginPath()
      if (horizontal) { g.moveTo(px(v), top); g.lineTo(px(v), top + ph) } else { g.moveTo(left, py(v)); g.lineTo(right, py(v)) }
      g.stroke(); g.fillStyle = '#555'
      const lbl = Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10)
      if (horizontal) g.fillText(lbl, px(v), top + ph + 10); else g.fillText(lbl, left - 6, py(v))
    }
    const n = c.labels.length, band = (horizontal ? ph : pw) / Math.max(1, n)
    c.labels.forEach((lbl, i) => {
      g.fillStyle = '#555'
      const pos = (horizontal ? top : left) + band * (i + 0.5)
      if (horizontal) { g.textAlign = 'right'; g.fillText(lbl.slice(0, 10), left - 6, pos) } else { g.textAlign = 'center'; g.fillText(lbl.slice(0, 12), pos, top + ph + 12) }
    })
    if (c.kind === 'line') {
      c.series.forEach((s, si) => {
        g.strokeStyle = col(si); g.lineWidth = 2.2; g.beginPath()
        s.values.forEach((v, i) => { const x = left + band * (i + 0.5), y = py(v); if (i) g.lineTo(x, y); else g.moveTo(x, y) })
        g.stroke(); g.fillStyle = col(si)
        s.values.forEach((v, i) => { g.beginPath(); g.arc(left + band * (i + 0.5), py(v), 3, 0, Math.PI * 2); g.fill() })
      })
    } else {
      const ns = c.series.length, bw = (band * 0.7) / ns
      c.series.forEach((s, si) => s.values.forEach((v, i) => {
        g.fillStyle = col(si)
        const off = band * 0.15 + bw * si
        if (horizontal) g.fillRect(px(Math.min(0, v)), top + band * i + off, Math.abs(px(v) - px(0)), bw)
        else g.fillRect(left + band * i + off, py(Math.max(0, v)), bw, Math.abs(py(v) - py(0)))
      }))
    }
  }
  // legend
  if (legendItems.length) {
    g.textAlign = 'left'
    let x = 10
    legendItems.slice(0, 8).forEach((l, i) => {
      g.fillStyle = c.kind === 'pie' ? COLORS[i % COLORS.length]! : col(i); g.fillRect(x, h - 17, 10, 10)
      g.fillStyle = '#333'; g.fillText(l.slice(0, 18), x + 14, h - 11)
      x += 24 + g.measureText(l.slice(0, 18)).width
    })
  }
  return cv.toDataURL('image/png')
}
