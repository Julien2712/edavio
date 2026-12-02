import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Columns2, Maximize2, Rows2, Trash2 } from 'lucide-react'

const EDGE_THRESHOLD = 6
const MIN_COL_PX = 32
const MIN_ROW_PX = 28

interface CellGridPos {
  row: number
  col: number
  colSpan: number
}

type HoverTarget =
  | { kind: 'col'; table: HTMLTableElement; colIndex: number; x: number; top: number; height: number }
  | { kind: 'table-width'; table: HTMLTableElement; x: number; top: number; height: number }
  | { kind: 'row'; table: HTMLTableElement; row: HTMLTableRowElement; y: number; left: number; width: number }

interface TableRect {
  left: number
  top: number
  width: number
  height: number
}

interface GuideLine {
  orientation: 'vertical' | 'horizontal'
  left: number
  top: number
  length: number
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

function getEditorInnerWidth(editor: HTMLElement): number {
  const cs = getComputedStyle(editor)
  return Math.max(200, editor.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0))
}

/** Maps every cell in a table to its logical grid coordinates, respecting colSpan and rowSpan. */
function getCellGrid(table: HTMLTableElement): { map: Map<HTMLTableCellElement, CellGridPos>; colCount: number } {
  const map = new Map<HTMLTableCellElement, CellGridPos>()
  const occupied = new Set<string>()
  const rows = Array.from(table.rows)
  let colCount = 0
  for (let r = 0; r < rows.length; r++) {
    let c = 0
    for (const cell of Array.from(rows[r]!.cells)) {
      while (occupied.has(`${r}:${c}`)) c++
      const cs = Math.max(1, cell.colSpan || 1)
      const rs = Math.max(1, cell.rowSpan || 1)
      map.set(cell, { row: r, col: c, colSpan: cs })
      colCount = Math.max(colCount, c + cs)
      for (let dr = 0; dr < rs; dr++) {
        for (let dc = 0; dc < cs; dc++) occupied.add(`${r + dr}:${c + dc}`)
      }
      c += cs
    }
  }
  return { map, colCount }
}

/** Ensures the table uses fixed layout and a percentage-based <colgroup>, returning column percentages. */
function ensureColGroup(table: HTMLTableElement): number[] {
  const { map, colCount } = getCellGrid(table)
  if (colCount === 0) return []

  let colgroup = Array.from(table.children).find((el) => el.tagName === 'COLGROUP') as HTMLTableColElement | undefined
  if (colgroup && colgroup.children.length === colCount) {
    const pcts = Array.from(colgroup.children).map((c) => parseFloat((c as HTMLElement).style.width || '0'))
    const sum = pcts.reduce((a, b) => a + b, 0)
    if (pcts.every((p) => p > 0) && Math.abs(sum - 100) < 2) {
      table.style.tableLayout = 'fixed'
      return pcts
    }
  }

  // Measure current pixel width per column before locking layout
  const tableRect = table.getBoundingClientRect()
  const totalPx = Math.max(1, tableRect.width)
  const colPx = new Array<number>(colCount).fill(0)

  for (const [cell, pos] of map) {
    if (pos.colSpan === 1 && colPx[pos.col] === 0) {
      colPx[pos.col] = cell.getBoundingClientRect().width
    }
  }
  const missing = colPx.filter((w) => w <= 0).length
  const used = colPx.reduce((a, b) => a + b, 0)
  const fallback = missing > 0 ? Math.max(MIN_COL_PX, (totalPx - used) / missing || totalPx / colCount) : totalPx / colCount
  const rawSum = colPx.reduce((a, w) => a + (w > 0 ? w : fallback), 0) || totalPx
  const pcts = colPx.map((w) => ((w > 0 ? w : fallback) / rawSum) * 100)

  if (!colgroup) {
    colgroup = document.createElement('colgroup')
    table.insertBefore(colgroup, table.firstChild)
  }
  colgroup.innerHTML = ''
  for (const pct of pcts) {
    const col = document.createElement('col')
    col.style.width = `${pct.toFixed(2)}%`
    colgroup.appendChild(col)
  }

  for (const cell of map.keys()) {
    cell.style.removeProperty('width')
    cell.removeAttribute('width')
  }
  table.style.tableLayout = 'fixed'
  if (!table.style.width) table.style.width = '100%'
  return pcts
}

function applyColPcts(table: HTMLTableElement, pcts: number[]) {
  const sum = pcts.reduce((a, b) => a + b, 0) || 100
  const normalized = pcts.map((p) => (p / sum) * 100)
  let colgroup = Array.from(table.children).find((el) => el.tagName === 'COLGROUP')
  if (!colgroup) {
    ensureColGroup(table)
    colgroup = Array.from(table.children).find((el) => el.tagName === 'COLGROUP')
  }
  if (!colgroup) return
  while (colgroup.children.length < normalized.length) colgroup.appendChild(document.createElement('col'))
  while (colgroup.children.length > normalized.length) colgroup.lastElementChild?.remove()
  normalized.forEach((pct, i) => {
    ;(colgroup.children[i] as HTMLElement).style.width = `${pct.toFixed(2)}%`
  })
}

function detectHoverTarget(editor: HTMLElement, clientX: number, clientY: number): HoverTarget | null {
  const tables = Array.from(editor.querySelectorAll('table'))
  for (const table of tables) {
    const tRect = table.getBoundingClientRect()
    if (clientY < tRect.top - EDGE_THRESHOLD || clientY > tRect.bottom + EDGE_THRESHOLD) continue
    if (clientX < tRect.left - EDGE_THRESHOLD || clientX > tRect.right + EDGE_THRESHOLD) continue

    const { map, colCount } = getCellGrid(table)
    if (colCount === 0) continue

    // Outer right edge of table -> resize whole table width
    if (Math.abs(clientX - tRect.right) <= EDGE_THRESHOLD) {
      return { kind: 'table-width', table, x: tRect.right, top: tRect.top, height: tRect.height }
    }

    // Check cells under cursor vertically for column border or row border
    for (const [cell, pos] of map) {
      const cRect = cell.getBoundingClientRect()
      if (clientY < cRect.top - 2 || clientY > cRect.bottom + EDGE_THRESHOLD) continue

      if (pos.col + pos.colSpan < colCount && Math.abs(clientX - cRect.right) <= EDGE_THRESHOLD) {
        return { kind: 'col', table, colIndex: pos.col + pos.colSpan - 1, x: cRect.right, top: tRect.top, height: tRect.height }
      }
      if (pos.col > 0 && Math.abs(clientX - cRect.left) <= EDGE_THRESHOLD) {
        return { kind: 'col', table, colIndex: pos.col - 1, x: cRect.left, top: tRect.top, height: tRect.height }
      }
    }

    for (const row of Array.from(table.rows)) {
      const rRect = row.getBoundingClientRect()
      if (Math.abs(clientY - rRect.bottom) <= EDGE_THRESHOLD - 1) {
        return { kind: 'row', table, row, y: rRect.bottom, left: tRect.left, width: tRect.width }
      }
    }
  }
  return null
}

function createEmptyCell(tag: 'th' | 'td'): HTMLTableCellElement {
  const cell = document.createElement(tag)
  cell.appendChild(document.createElement('br'))
  return cell
}

interface Props {
  editorRef: RefObject<HTMLDivElement | null>
  wrapperRef: RefObject<HTMLDivElement | null>
  onMutate: () => void
}

/** Provides mouse drag resizing for table columns, rows, and table width, plus a contextual table action bar. */
export function TableOverlay({ editorRef, wrapperRef, onMutate }: Props) {
  const { t } = useTranslation()
  const [guide, setGuide] = useState<GuideLine | null>(null)
  const [activeRect, setActiveRect] = useState<TableRect | null>(null)
  const activeRef = useRef<{ table: HTMLTableElement; cell: HTMLTableCellElement | null } | null>(null)
  const draggingRef = useRef(false)

  const toOverlayGuide = useCallback((target: HoverTarget): GuideLine | null => {
    const wrap = wrapperRef.current
    if (!wrap) return null
    const wr = wrap.getBoundingClientRect()
    if (target.kind === 'row') {
      return { orientation: 'horizontal', left: target.left - wr.left, top: target.y - wr.top, length: target.width }
    }
    return { orientation: 'vertical', left: target.x - wr.left, top: target.top - wr.top, length: target.height }
  }, [wrapperRef])

  const refreshActiveBox = useCallback(() => {
    const editor = editorRef.current
    const wrap = wrapperRef.current
    if (!editor || !wrap) { activeRef.current = null; setActiveRect(null); return }
    const sel = window.getSelection()
    const anchor = sel?.anchorNode
    const el = anchor instanceof Element ? anchor : anchor?.parentElement
    const cell = el?.closest('td, th') as HTMLTableCellElement | null
    const table = cell?.closest('table') as HTMLTableElement | null
    if (!table || !editor.contains(table)) {
      activeRef.current = null
      setActiveRect(null)
      return
    }
    activeRef.current = { table, cell }
    const wr = wrap.getBoundingClientRect()
    const tr = table.getBoundingClientRect()
    setActiveRect({ left: tr.left - wr.left, top: tr.top - wr.top, width: tr.width, height: tr.height })
  }, [editorRef, wrapperRef])

  // Track caret inside tables
  useEffect(() => {
    const onSel = () => {
      if (!draggingRef.current) refreshActiveBox()
    }
    document.addEventListener('selectionchange', onSel)
    window.addEventListener('resize', onSel)
    return () => {
      document.removeEventListener('selectionchange', onSel)
      window.removeEventListener('resize', onSel)
    }
  }, [refreshActiveBox])

  const startTableWidthDrag = useCallback((table: HTMLTableElement, startX: number) => {
    const editor = editorRef.current
    const wrap = wrapperRef.current
    if (!editor || !wrap) return
    draggingRef.current = true
    const pcts = ensureColGroup(table)
    const startWidth = table.getBoundingClientRect().width
    const maxWidth = getEditorInnerWidth(editor)
    const minWidth = Math.min(maxWidth, Math.max(100, pcts.length * MIN_COL_PX))
    document.body.style.cursor = 'col-resize'

    const onMove = (ev: MouseEvent) => {
      const next = clamp(startWidth + (ev.clientX - startX), minWidth, maxWidth)
      table.style.width = next >= maxWidth - 4 ? '100%' : `${Math.round(next)}px`
      const wr = wrap.getBoundingClientRect()
      const tr = table.getBoundingClientRect()
      setGuide({ orientation: 'vertical', left: tr.right - wr.left, top: tr.top - wr.top, length: tr.height })
      if (activeRef.current?.table === table) {
        setActiveRect({ left: tr.left - wr.left, top: tr.top - wr.top, width: tr.width, height: tr.height })
      }
    }

    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
      draggingRef.current = false
      setGuide(null)
      refreshActiveBox()
      onMutate()
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [editorRef, wrapperRef, refreshActiveBox, onMutate])

  // Attach mouse listeners to editorRef for column/row/table border hover & drag
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return

    const onMouseMove = (e: MouseEvent) => {
      if (draggingRef.current) return
      const target = detectHoverTarget(editor, e.clientX, e.clientY)
      if (!target) {
        editor.style.cursor = ''
        setGuide(null)
        return
      }
      editor.style.cursor = target.kind === 'row' ? 'row-resize' : 'col-resize'
      setGuide(toOverlayGuide(target))
    }

    const onMouseLeave = () => {
      if (!draggingRef.current) {
        editor.style.cursor = ''
        setGuide(null)
      }
    }

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const target = detectHoverTarget(editor, e.clientX, e.clientY)
      if (!target) return
      e.preventDefault()

      if (target.kind === 'table-width') {
        startTableWidthDrag(target.table, e.clientX)
        return
      }

      const wrap = wrapperRef.current
      if (!wrap) return
      draggingRef.current = true

      if (target.kind === 'col') {
        const { table, colIndex } = target
        const startPcts = ensureColGroup(table)
        const tableWidth = Math.max(1, table.getBoundingClientRect().width)
        const startX = e.clientX
        const pairPct = (startPcts[colIndex] ?? 0) + (startPcts[colIndex + 1] ?? 0)
        const minPct = Math.min(pairPct / 2, (MIN_COL_PX / tableWidth) * 100)
        document.body.style.cursor = 'col-resize'

        const onMove = (ev: MouseEvent) => {
          const deltaPct = ((ev.clientX - startX) / tableWidth) * 100
          const leftPct = clamp((startPcts[colIndex] ?? 0) + deltaPct, minPct, pairPct - minPct)
          const rightPct = pairPct - leftPct
          const next = [...startPcts]
          next[colIndex] = leftPct
          next[colIndex + 1] = rightPct
          applyColPcts(table, next)

          const wr = wrap.getBoundingClientRect()
          const tr = table.getBoundingClientRect()
          const leftOffset = next.slice(0, colIndex + 1).reduce((a, b) => a + b, 0) / 100
          setGuide({ orientation: 'vertical', left: tr.left - wr.left + tr.width * leftOffset, top: tr.top - wr.top, length: tr.height })
        }

        const onUp = () => {
          window.removeEventListener('mousemove', onMove)
          window.removeEventListener('mouseup', onUp)
          document.body.style.cursor = ''
          draggingRef.current = false
          setGuide(null)
          refreshActiveBox()
          onMutate()
        }

        window.addEventListener('mousemove', onMove)
        window.addEventListener('mouseup', onUp)
        return
      }

      // Row height drag
      const { table, row } = target
      const startY = e.clientY
      const startH = row.getBoundingClientRect().height
      document.body.style.cursor = 'row-resize'

      const onMove = (ev: MouseEvent) => {
        const nextH = Math.max(MIN_ROW_PX, Math.round(startH + (ev.clientY - startY)))
        row.style.height = `${nextH}px`
        const wr = wrap.getBoundingClientRect()
        const tr = table.getBoundingClientRect()
        const rr = row.getBoundingClientRect()
        setGuide({ orientation: 'horizontal', left: tr.left - wr.left, top: rr.bottom - wr.top, length: tr.width })
        if (activeRef.current?.table === table) {
          setActiveRect({ left: tr.left - wr.left, top: tr.top - wr.top, width: tr.width, height: tr.height })
        }
      }

      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        document.body.style.cursor = ''
        draggingRef.current = false
        setGuide(null)
        refreshActiveBox()
        onMutate()
      }

      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    }

    editor.addEventListener('mousemove', onMouseMove)
    editor.addEventListener('mouseleave', onMouseLeave)
    editor.addEventListener('mousedown', onMouseDown)
    return () => {
      editor.removeEventListener('mousemove', onMouseMove)
      editor.removeEventListener('mouseleave', onMouseLeave)
      editor.removeEventListener('mousedown', onMouseDown)
    }
  }, [editorRef, wrapperRef, toOverlayGuide, startTableWidthDrag, refreshActiveBox, onMutate])

  const addRow = () => {
    const active = activeRef.current
    if (!active) return
    const { table, cell } = active
    const { colCount } = getCellGrid(table)
    const curRow = cell?.closest('tr') ?? table.rows[table.rows.length - 1]
    const parent = curRow?.parentElement ?? table.tBodies[0] ?? table
    const tr = document.createElement('tr')
    for (let i = 0; i < Math.max(1, colCount); i++) tr.appendChild(createEmptyCell('td'))
    if (curRow && parent === curRow.parentElement) {
      if (parent.tagName === 'THEAD') {
        const tbody = table.tBodies[0] ?? table.appendChild(document.createElement('tbody'))
        tbody.insertBefore(tr, tbody.firstChild)
      } else {
        parent.insertBefore(tr, curRow.nextSibling)
      }
    } else {
      parent.appendChild(tr)
    }
    refreshActiveBox()
    onMutate()
  }

  const deleteRow = () => {
    const active = activeRef.current
    if (!active) return
    const { table, cell } = active
    const curRow = cell?.closest('tr')
    if (!curRow) return
    if (table.rows.length <= 1) {
      table.remove()
    } else {
      curRow.remove()
    }
    refreshActiveBox()
    onMutate()
  }

  const addCol = () => {
    const active = activeRef.current
    if (!active) return
    const { table, cell } = active
    const pcts = ensureColGroup(table)
    const { map } = getCellGrid(table)
    const pos = cell ? map.get(cell) : undefined
    const insertAt = pos ? pos.col + pos.colSpan : pcts.length

    for (const row of Array.from(table.rows)) {
      const isHead = row.parentElement?.tagName === 'THEAD'
      const cells = Array.from(row.cells)
      const before = cells.find((c) => {
        const p = map.get(c)
        return p && p.col >= insertAt
      })
      row.insertBefore(createEmptyCell(isHead ? 'th' : 'td'), before ?? null)
    }

    const newColPct = 100 / (pcts.length + 1)
    const scale = (100 - newColPct) / 100
    const next = pcts.map((p) => p * scale)
    next.splice(insertAt, 0, newColPct)
    applyColPcts(table, next)
    refreshActiveBox()
    onMutate()
  }

  const deleteCol = () => {
    const active = activeRef.current
    if (!active) return
    const { table, cell } = active
    const pcts = ensureColGroup(table)
    if (pcts.length <= 1) {
      table.remove()
      refreshActiveBox()
      onMutate()
      return
    }
    const { map } = getCellGrid(table)
    const targetCol = cell ? (map.get(cell)?.col ?? 0) : pcts.length - 1
    for (const row of Array.from(table.rows)) {
      for (const c of Array.from(row.cells)) {
        const p = map.get(c)
        if (!p) continue
        if (targetCol >= p.col && targetCol < p.col + p.colSpan) {
          if (p.colSpan > 1) c.colSpan = p.colSpan - 1
          else c.remove()
        }
      }
    }
    const next = pcts.filter((_, i) => i !== targetCol)
    applyColPcts(table, next)
    refreshActiveBox()
    onMutate()
  }

  const resetWidth = () => {
    const active = activeRef.current
    if (!active) return
    const { table } = active
    const pcts = ensureColGroup(table)
    table.style.width = '100%'
    applyColPcts(table, pcts.map(() => 100 / Math.max(1, pcts.length)))
    refreshActiveBox()
    onMutate()
  }

  const deleteTable = () => {
    const active = activeRef.current
    if (!active) return
    active.table.remove()
    activeRef.current = null
    setActiveRect(null)
    onMutate()
  }

  return (
    <div className="pointer-events-none absolute inset-0 print:hidden">
      {guide && (
        <div
          style={
            guide.orientation === 'vertical'
              ? { left: guide.left - 1, top: guide.top, width: 2, height: guide.length }
              : { left: guide.left, top: guide.top - 1, width: guide.length, height: 2 }
          }
          className="absolute z-20 bg-indigo-500/80"
        />
      )}

      {activeRect && (
        <>
          {/* Contextual mini-toolbar above the active table */}
          <div
            onMouseDown={(e) => e.preventDefault()}
            style={{ left: Math.max(8, activeRect.left), top: Math.max(4, activeRect.top - 32) }}
            className="pointer-events-auto absolute z-30 flex items-center gap-0.5 rounded-lg border border-zinc-200 bg-white/95 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 shadow-md backdrop-blur-sm"
          >
            <button type="button" onClick={addRow} title={t('tools.documentEditor.addRow')} className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-zinc-100">
              <Rows2 className="size-3" />+{t('tools.documentEditor.rowShort')}
            </button>
            <button type="button" onClick={deleteRow} title={t('tools.documentEditor.deleteRow')} className="rounded px-1.5 py-0.5 hover:bg-zinc-100">
              −{t('tools.documentEditor.rowShort')}
            </button>
            <span className="mx-0.5 h-3.5 w-px bg-zinc-200" />
            <button type="button" onClick={addCol} title={t('tools.documentEditor.addCol')} className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-zinc-100">
              <Columns2 className="size-3" />+{t('tools.documentEditor.colShort')}
            </button>
            <button type="button" onClick={deleteCol} title={t('tools.documentEditor.deleteCol')} className="rounded px-1.5 py-0.5 hover:bg-zinc-100">
              −{t('tools.documentEditor.colShort')}
            </button>
            <span className="mx-0.5 h-3.5 w-px bg-zinc-200" />
            <button type="button" onClick={resetWidth} title={t('tools.documentEditor.resetTableWidth')} className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-zinc-100">
              <Maximize2 className="size-3" />100%
            </button>
            <button type="button" onClick={deleteTable} title={t('tools.documentEditor.deleteTable')} className="rounded p-1 text-red-600 hover:bg-red-50">
              <Trash2 className="size-3" />
            </button>
          </div>

          {/* Bottom-right table width resize handle */}
          <div
            title={t('tools.documentEditor.resizeTableHint')}
            onMouseDown={(e) => {
              e.preventDefault()
              e.stopPropagation()
              if (activeRef.current) startTableWidthDrag(activeRef.current.table, e.clientX)
            }}
            style={{ left: activeRect.left + activeRect.width - 5, top: activeRect.top + activeRect.height - 5 }}
            className="pointer-events-auto absolute z-30 size-2.5 cursor-ew-resize rounded-xs border border-white bg-indigo-600 shadow-sm hover:scale-125"
          />
        </>
      )}
    </div>
  )
}
