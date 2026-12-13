import type { IBuffer } from '@xterm/xterm'
import {
  GUTTER_PREFIX,
  PROSE_PREFIX,
  isRtl,
  isRtlProse,
  type BidiDirection
} from './terminal-bidi-engine'

const LOOKBACK = 200
const TABLE = /[─━═]|[│┃║].*[│┃║]/
const LIST_MARKER = /^(?:[^\p{L}\p{N}\s]|\d+[.)]) /u

type Columns = { from: number; to: number }

function text(buffer: IBuffer, row: number, { from, to }: Columns): string {
  return buffer.getLine(row)?.translateToString(true, from, to) ?? ''
}

/** True when the application wrapped a paragraph itself and this row carries on from the row above. */
function continues(buffer: IBuffer, row: number, pane: Columns): boolean {
  if (row <= 0 || buffer.getLine(row)?.isWrapped || buffer.getLine(row - 1)?.isWrapped) {
    return false
  }
  const above = text(buffer, row - 1, pane)
  const current = text(buffer, row, pane)
  if (!above.trim() || !current.trim() || TABLE.test(above) || TABLE.test(current)) {
    return false
  }
  const body = current.replace(GUTTER_PREFIX, '')
  const aboveBody = above.replace(GUTTER_PREFIX, '')
  if (current.length - body.length !== above.length - aboveBody.length || LIST_MARKER.test(body)) {
    return false
  }
  // A word wrap only happens when the next word did not fit on the row above.
  const word = /^\S+/.exec(body)?.[0].length ?? 0
  return above.length + 1 + word > pane.to - pane.from
}

/**
 * TUIs hard-wrap prose into separate terminal lines. Give every continuation row the base
 * direction of the row that starts its paragraph (UAX #9 P2/P3 over the logical paragraph).
 */
export function inheritedBidiDirection(
  buffer: IBuffer,
  row: number,
  heads: Map<number, number>,
  from = 0,
  to = Infinity
): BidiDirection | undefined {
  const pane = { from, to }
  // Rows of a pane are told apart by the column the pane starts in.
  const key = (line: number): number => line * 0x10000 + from
  let head = row
  for (let depth = 0; depth < LOOKBACK && continues(buffer, head, pane); depth++) {
    head--
    const known = heads.get(key(head))
    if (known !== undefined) {
      head = known
      break
    }
  }
  heads.set(key(row), head)
  if (head === row) {
    return undefined
  }
  const line = text(buffer, head, pane)
  const body = line.replace(PROSE_PREFIX, '')
  return isRtlProse(body) || isRtl(line) ? 'rtl' : 'ltr'
}
