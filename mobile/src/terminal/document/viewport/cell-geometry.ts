import { getCellHeight, getCellWidth, getTotalScale } from './cell-metrics'
import type { TerminalDocumentScope } from '../document-scope'
import { terminalBidiGeometry } from '../../../../../src/shared/terminal/bidi/terminal-bidi-addon'

export function cellToViewportPx(
  scope: TerminalDocumentScope,
  col: number,
  absRow: number,
  edge: 'start' | 'end' = 'start'
) {
  if (!scope.term) {
    return { x: 0, y: 0 }
  }
  const cellW = getCellWidth(scope)
  const cellH = getCellHeight(scope)
  const viewportRow = absRow - scope.term.buffer.active.viewportY
  const visual =
    terminalBidiGeometry(scope.term)?.logicalToVisual(absRow, col, edge) ??
    col + (edge === 'end' ? 1 : 0)
  const sx = visual * cellW
  const sy = viewportRow * cellH
  const total = getTotalScale(scope)
  return { x: sx * total + scope.panX, y: sy * total + scope.panY }
}

export function getLineText(scope: TerminalDocumentScope, absRow: number) {
  if (!scope.term) {
    return ''
  }
  const line = scope.term.buffer.active.getLine(absRow)
  if (!line) {
    return ''
  }
  return line.translateToString(false)
}

// Wide cells collapse in strings; convert cell columns to string offsets before slicing row text.
export function cellColToStringIndex(scope: TerminalDocumentScope, absRow: number, col: number) {
  if (!scope.term) {
    return col
  }
  const line = scope.term.buffer.active.getLine(absRow)
  if (!line) {
    return col
  }
  return line.translateToString(false, 0, col).length
}
