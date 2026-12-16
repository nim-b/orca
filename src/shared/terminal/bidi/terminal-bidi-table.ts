import type { IBuffer, IBufferLine } from '@xterm/xterm'
import {
  BIDI_TEXT,
  BOX_DRAWING,
  BOX_FRAME,
  TABLE_BORDER,
  bidi,
  isRtlProse,
  resolveLevels,
  type BidiDirection
} from './terminal-bidi-engine'
import type { BidiCell } from './terminal-bidi-layout'

const LOOKBACK = 64

type CellText = { text: string; width: number; word: number }

function firstStrong(text: string): BidiDirection | undefined {
  for (const character of text) {
    const type = bidi.getBidiCharTypeName(character)
    if (type === 'L') {
      return 'ltr'
    }
    if (type === 'R' || type === 'AL') {
      return 'rtl'
    }
  }
  return undefined
}

function cellText(
  line: IBufferLine | undefined,
  left: number,
  right: number
): CellText | undefined {
  if (
    !TABLE_BORDER.test(line?.getCell(left)?.getChars() ?? '') ||
    !TABLE_BORDER.test(line?.getCell(right)?.getChars() ?? '')
  ) {
    return undefined
  }
  let text = ''
  let first = -1
  let last = -1
  let word = 0
  let inWord = true
  for (let column = left + 1; column < right; column++) {
    const cell = line?.getCell(column)
    const chars = cell?.getChars() ?? ''
    const width = cell?.getWidth() ?? 1
    if (!width && !chars) {
      continue
    }
    if (!chars || chars === ' ') {
      inWord &&= first < 0
      text += first < 0 ? '' : ' '
      continue
    }
    first = first < 0 ? column : first
    last = column + Math.max(1, width) - 1
    word += inWord ? Math.max(1, width) : 0
    text += chars
  }
  return first < 0 ? undefined : { text: text.trimEnd(), width: last - first + 1, word }
}

/** A multi-line table cell is one paragraph: take the direction of the lines wrapped above. */
function cellDirection(
  buffer: IBuffer,
  row: number,
  left: number,
  right: number,
  word: number,
  prose: boolean
): BidiDirection | undefined {
  let direction: BidiDirection | undefined
  for (let depth = 0; depth < LOOKBACK && row > 0; depth++, row--) {
    const above = cellText(buffer.getLine(row - 1), left, right)
    // The cell continues the line above only when its first word could not fit there.
    if (!above || above.width + 1 + word <= right - left - 3) {
      break
    }
    direction = (prose && isRtlProse(above.text) ? 'rtl' : firstStrong(above.text)) ?? direction
    word = above.word
  }
  return direction
}

/**
 * Box-drawing characters delimit table cells and titled box borders. Borders and column order stay on the grid;
 * each cell is resolved as its own isolated paragraph.
 */
export function tableRowLevels(
  buffer: IBuffer,
  row: number,
  cells: BidiCell[],
  text: string,
  mirror: boolean
): Uint8Array | undefined {
  const bounds = [-1]
  let framed = false
  for (const [index, cell] of cells.entries()) {
    if (BOX_DRAWING.test(cell.text)) {
      bounds.push(index)
      framed ||= BOX_FRAME.test(cell.text)
    }
  }
  if (!framed || bounds.length < 3) {
    return undefined
  }
  bounds.push(cells.length)
  const levels = new Uint8Array(text.length)
  const offsetAfter = (index: number): number => cells[index].offset + cells[index].text.length
  for (let bound = 0; bound + 1 < bounds.length; bound++) {
    const from = bounds[bound] + 1
    const to = bounds[bound + 1] - 1
    let start = from
    let end = to
    while (start <= end && cells[start].text === ' ') {
      start++
    }
    while (end >= start && cells[end].text === ' ') {
      end--
    }
    if (start > end) {
      continue
    }
    const bordered = bound > 0 && bound + 2 < bounds.length
    // A box with one cell frames prose, so a leading Latin name must not turn it around.
    const prose = mirror && bordered && bounds.length === 4
    let word = 0
    for (let index = start; index <= end && cells[index].text !== ' '; index++) {
      word += cells[index].width
    }
    const content = text.slice(cells[start].offset, offsetAfter(end))
    let direction = bordered
      ? cellDirection(buffer, row, cells[from - 1].column, cells[to + 1].column, word, prose)
      : undefined
    if (prose && !direction && isRtlProse(content)) {
      direction = 'rtl'
    }
    if (direction !== 'rtl' && !BIDI_TEXT.test(content)) {
      continue
    }
    const level = resolveLevels(text, cells[start].offset, offsetAfter(end), direction, levels)
    // Start RTL text at the cell's right edge by mirroring the padding the writer left-aligned with.
    if (mirror && bordered && level === 1 && start - from < to - end) {
      resolveLevels(text, cells[from].offset, offsetAfter(to), 'rtl', levels)
    }
  }
  return levels
}
