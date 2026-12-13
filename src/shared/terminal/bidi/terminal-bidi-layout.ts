import type { IBuffer, IBufferCell } from '@xterm/xterm'
import { BIDI_TEXT, type BidiDirection } from './terminal-bidi-engine'
import { layoutPaneRow, paneSplits } from './terminal-bidi-panes'
import { resolveProse } from './terminal-bidi-prose'
import { visualRuns } from './terminal-bidi-runs'
import { tableRowLevels } from './terminal-bidi-table'

const BLANK = /^ *$/

export type BidiCell = {
  column: number
  width: number
  cell: IBufferCell
  text: string
  offset: number
}

export type BidiFragment = { cell: BidiCell; text: string; start: number; end: number }
export type BidiRun = { level: number; fragments: BidiFragment[]; column: number; width: number }
export type BidiCellBox = {
  column: number
  width: number
  left: number
  right: number
  rtl: boolean
}
export type BidiRow = {
  row: number
  cells: BidiCell[]
  runs: BidiRun[]
  boxes: BidiCellBox[]
  // A wide cell shares the same box across every logical column it covers.
  boxesByColumn: (BidiCellBox | undefined)[]
  width: number
  visualEnd: number
  paddingEnd?: number
}

type ParagraphRow = { row: number; cells: BidiCell[]; start: number; end: number }

/** Resolve the entire wrapped paragraph, then L1/L2 at the existing terminal wrap boundaries. */
export function layoutTerminalParagraph(
  buffer: IBuffer,
  first: number,
  last: number,
  cols: number,
  cursorRow: number,
  cursorColumn: number,
  alignProse: boolean,
  inherit?: (from: number, to: number) => BidiDirection | undefined
): BidiRow[] {
  let paragraphText = ''
  for (let row = first; row <= last; row++) {
    paragraphText += buffer.getLine(row)?.translateToString(row === last) ?? ''
  }
  if (!BIDI_TEXT.test(paragraphText)) {
    return []
  }
  // A resize may mark a TUI row as wrapped. A visible seam still takes precedence over reflow.
  const paneRows = new Map<number, number[]>()
  for (let row = first; row <= last; row++) {
    const splits = paneSplits(buffer, row, cols)
    if (splits.length) {
      paneRows.set(row, splits)
    }
  }
  const rows: ParagraphRow[] = []
  let text = ''
  for (let row = first; row <= last; row++) {
    const line = buffer.getLine(row)
    if (!line) {
      continue
    }
    const start = text.length
    const cells: BidiCell[] = []
    const trimmed = row < last ? cols : line.translateToString(true).length
    let stringLength = 0
    for (let column = 0; column < cols;) {
      const cell = line.getCell(column)
      if (!cell) {
        break
      }
      const cellWidth = cell.getWidth()
      const chars = cell.getChars()
      if (!cellWidth && !chars) {
        column++
        continue
      }
      if (
        row === last &&
        !paneRows.size &&
        stringLength >= trimmed &&
        !(row === cursorRow && column <= cursorColumn)
      ) {
        break
      }
      const value = chars || ' '
      const width = Math.max(1, cellWidth)
      cells.push({ column, width, cell, text: value, offset: text.length })
      text += value
      stringLength += value.length
      column += width
    }
    rows.push({ row, cells, start, end: text.length })
  }
  if (!BIDI_TEXT.test(text)) {
    return []
  }
  const mirror = alignProse && first !== cursorRow
  if (paneRows.size) {
    return rows.flatMap(({ row, cells, start, end }) => {
      const rowText = text.slice(start, end)
      if (!BIDI_TEXT.test(rowText)) {
        return []
      }
      for (const cell of cells) {
        cell.offset -= start
      }
      return layoutPaneRow(
        buffer,
        row,
        cells,
        rowText,
        paneRows.get(row) ?? [],
        cols,
        alignProse,
        mirror,
        inherit
      )
    })
  }
  const levels = new Uint8Array(text.length)
  let anchor = false
  let prefix = 0
  const table =
    first === last ? tableRowLevels(buffer, first, rows[0].cells, text, mirror) : undefined
  if (table) {
    levels.set(table)
  } else {
    const inherited = alignProse ? inherit?.(0, cols) : undefined
    ;({ anchor, prefix } = resolveProse(text, 0, text.length, rows, alignProse, inherited, levels))
  }
  return rows.map((line): BidiRow => {
    let end = line.cells.length
    if (anchor) {
      while (end && BLANK.test(line.cells[end - 1].text)) {
        end--
      }
    }
    const cells = end === line.cells.length ? line.cells : line.cells.slice(0, end)
    const runs = visualRuns(cells, levels, !!table)
    const visualWidth = runs.reduce((total, run) => total + run.width, 0)
    const bodyRun = anchor ? runs.findIndex((run) => run.fragments[0].start >= prefix) : -1
    let column = 0
    let paddingEnd: number | undefined
    for (const [index, run] of runs.entries()) {
      if (index === bodyRun && visualWidth < cols) {
        column += cols - visualWidth
        paddingEnd = column
      }
      run.column = column
      column += run.width
    }
    const lastCell = cells[end - 1]
    const width = lastCell ? lastCell.column + lastCell.width : 0
    return {
      row: line.row,
      cells,
      runs,
      boxes: [],
      boxesByColumn: [],
      width,
      visualEnd: paddingEnd === undefined ? width : cols,
      paddingEnd
    }
  })
}

export function paragraphBounds(buffer: IBuffer, row: number): [number, number] {
  let first = row
  let last = row
  while (first > 0 && buffer.getLine(first)?.isWrapped) {
    first--
  }
  while (last + 1 < buffer.length && buffer.getLine(last + 1)?.isWrapped) {
    last++
  }
  return [first, last]
}

export function hitBidiRow(row: BidiRow, visual: number, boundary: boolean): number {
  const boxes = row.boxes
  if (!boxes.length) {
    return boundary ? Math.round(visual) : Math.floor(visual)
  }
  let closest: BidiCellBox | undefined
  let distance = Infinity
  for (const box of boxes) {
    const delta =
      visual < box.left ? box.left - visual : visual > box.right ? visual - box.right : 0
    if (delta < distance) {
      closest = box
      distance = delta
      if (delta === 0) {
        break
      }
    }
  }
  if (!closest || visual > row.visualEnd || (!boundary && visual === row.visualEnd)) {
    return boundary ? Math.round(visual) : Math.floor(visual)
  }
  if (!boundary) {
    return closest.column
  }
  const after = visual > (closest.left + closest.right) / 2
  return closest.column + (after !== closest.rtl ? closest.width : 0)
}

export function edgeBidiRow(row: BidiRow, column: number, edge: 'start' | 'end'): number {
  const box = row.boxesByColumn[Math.floor(column)]
  if (!box && column === row.width && edge === 'start') {
    const previous = row.boxesByColumn[column - 1]
    if (previous) {
      return previous.rtl ? previous.left : previous.right
    }
  }
  if (!box) {
    return column + (edge === 'end' ? 1 : 0)
  }
  return (edge === 'start') !== box.rtl ? box.left : box.right
}
