import type { IBuffer } from '@xterm/xterm'
import { BIDI_TEXT, TABLE_BORDER, type BidiDirection } from './terminal-bidi-engine'
import type { BidiCell, BidiRow, BidiRun } from './terminal-bidi-layout'
import { resolveProse } from './terminal-bidi-prose'
import { visualRuns } from './terminal-bidi-runs'
import { tableRowLevels } from './terminal-bidi-table'

const VERTICAL = /^[│┃║╎╏┆┇┊┋▏▕]$/
const BLOCK = /^[\u2580-\u259f]$/
const BLANK = /^ *$/
// Colour changes can be highlights. A box-drawing divider needs less corroboration.
const PANE_ROWS = 4
const DIVIDER_LOOKAROUND = 2

function spans(row: number, holds: (row: number) => boolean): boolean {
  let count = 1
  for (let above = row - 1; count < PANE_ROWS && holds(above); above--) {
    count++
  }
  for (let below = row + 1; count < PANE_ROWS && holds(below); below++) {
    count++
  }
  return count >= PANE_ROWS
}

/**
 * Columns where a new pane starts on this row. A split-screen TUI separates panes by a
 * background change or a vertical bar that stays in one column on neighbouring rows; only an
 * edge with text to its left counts, so an indented single-pane row is left whole.
 */
export function paneSplits(buffer: IBuffer, row: number, cols: number): number[] {
  const scratch = buffer.getNullCell()
  const chars = (line: number, column: number): string =>
    buffer.getLine(line)?.getCell(column, scratch)?.getChars() ?? ''
  const background = (line: number, column: number): number | undefined => {
    const cell = buffer.getLine(line)?.getCell(column, scratch)
    return cell && cell.getBgColorMode() + cell.getBgColor()
  }
  const hasText = (column: number): boolean => !BLANK.test(chars(row, column))
  let text = 0
  while (text < cols && !hasText(text)) {
    text++
  }
  const seams: number[] = []
  for (let column = text + 1; column < cols; column++) {
    const left = background(row, column - 1)
    const right = background(row, column)
    const seam = (side: number, colour: number | undefined) => (line: number) =>
      background(line, column - 1) !== background(line, column) &&
      background(line, column - side) === colour
    if (left !== right && (spans(row, seam(0, right)) || spans(row, seam(1, left)))) {
      seams.push(column)
    }
  }
  const splits = new Set(seams)
  const isDivider = (line: number, column: number, value = chars(line, column)): boolean => {
    // A scrollbar can change shade or fill between rows. Horizontal block runs are graphics.
    if (BLOCK.test(value)) {
      return !BLOCK.test(chars(line, column - 1)) && !BLOCK.test(chars(line, column + 1))
    }
    return VERTICAL.test(value) || value === '|'
  }
  const isDividerNear = (column: number, step: number, needsLeftText: boolean): boolean => {
    for (let offset = 1; offset <= DIVIDER_LOOKAROUND; offset++) {
      const line = row + offset * step
      if (
        isDivider(line, column) &&
        (!needsLeftText || buffer.getLine(line)?.translateToString(true, 0, column).trim())
      ) {
        return true
      }
    }
    return false
  }
  let from = 0
  for (const to of [...seams, cols]) {
    const bars: number[] = []
    let borders = 0
    let first = from
    while (first < to && !hasText(first)) {
      first++
    }
    for (let column = from; column < to; column++) {
      const value = chars(row, column)
      borders += TABLE_BORDER.test(value) ? 1 : 0
      if (column === from) {
        continue
      }
      if (isDivider(row, column, value)) {
        const padded = column > first + 1 && !hasText(column - 1) && !hasText(column - 2)
        if (
          (padded && (VERTICAL.test(value) || (column === to - 1 && BLOCK.test(value)))) ||
          isDividerNear(column, -1, column <= first) ||
          isDividerNear(column, 1, column <= first)
        ) {
          bars.push(column)
        }
      }
    }
    // Tables already resolve their cells. Prefer the current divider if a resize moved it.
    if (borders < 2) {
      for (const column of bars) {
        splits.add(column).add(column + 1)
      }
      if (!bars.length) {
        for (let column = from + 1; column < to; column++) {
          if (
            BLANK.test(chars(row, column)) &&
            isDividerNear(column, -1, true) &&
            isDividerNear(column, 1, true)
          ) {
            splits.add(column).add(column + 1)
          }
        }
      }
    }
    from = to
  }
  splits.delete(cols)
  return [...splits].sort((a, b) => a - b)
}

/** Lay out a single row pane by pane: no cell leaves the columns of the pane it was written in. */
export function layoutPaneRow(
  buffer: IBuffer,
  row: number,
  cells: BidiCell[],
  text: string,
  splits: number[],
  cols: number,
  alignProse: boolean,
  mirror: boolean,
  inherit: ((from: number, to: number) => BidiDirection | undefined) | undefined
): BidiRow {
  const levels = new Uint8Array(text.length)
  const runs: BidiRun[] = []
  let index = 0
  let from = 0
  for (const to of [...splits, cols]) {
    const start = index
    while (index < cells.length && cells[index].column < to) {
      index++
    }
    let end = index
    while (end > start && BLANK.test(cells[end - 1].text)) {
      end--
    }
    if (end === start) {
      runs.push(...place(cells.slice(start, index), [], levels, false, -1))
      from = to
      continue
    }
    const content = cells.slice(start, end)
    const textStart = content[0].offset
    const textEnd = cells[end - 1].offset + cells[end - 1].text.length
    let table = false
    let prefix = -1
    if (BIDI_TEXT.test(text.slice(textStart, textEnd))) {
      const tableLevels = tableRowLevels(buffer, row, content, text, mirror)
      if (tableLevels) {
        table = true
        levels.set(tableLevels.subarray(textStart, textEnd), textStart)
      } else {
        const prose = resolveProse(
          text,
          textStart,
          textEnd,
          [{ start: textStart, end: textEnd, cells: content }],
          alignProse,
          alignProse ? inherit?.(from, to) : undefined,
          levels
        )
        prefix = prose.anchor ? prose.prefix : -1
      }
    }
    runs.push(...place(content, cells.slice(end, index), levels, table, prefix))
    from = to
  }
  // Chrome 74 WebViews do not implement Array.prototype.at.
  // eslint-disable-next-line unicorn/prefer-at
  const last = cells[cells.length - 1]
  const width = last ? last.column + last.width : 0
  return { row, cells, runs, boxes: [], boxesByColumn: [], width, visualEnd: width }
}

/** Position one pane's runs; an anchored body moves the pane's trailing blanks in front of it. */
function place(
  content: BidiCell[],
  blanks: BidiCell[],
  levels: Uint8Array,
  table: boolean,
  anchorOffset: number
): BidiRun[] {
  const runs = visualRuns(content, levels, table)
  const body =
    anchorOffset < 0 ? -1 : runs.findIndex((run) => run.fragments[0].start >= anchorOffset)
  if (blanks.length) {
    const gap: BidiRun = {
      // The blank beside the body stays beside it, as the trailing cells of an anchored row do.
      level: body < 0 ? 0 : 1,
      fragments: blanks.map((cell) => ({
        cell,
        text: cell.text,
        start: cell.offset,
        end: cell.offset + cell.text.length
      })),
      column: 0,
      width: blanks.reduce((total, cell) => total + cell.width, 0)
    }
    runs.splice(body < 0 ? runs.length : body, 0, gap)
  }
  let column = (content[0] ?? blanks[0])?.column ?? 0
  for (const run of runs) {
    run.column = column
    column += run.width
  }
  return runs
}
