import type { Terminal } from '@xterm/xterm'
import type { BidiRow } from './terminal-bidi-layout'
import type { BidiCore, BidiRowView } from './terminal-bidi-types'
import type { BidiCellPainter } from './terminal-bidi-cell-paint'

function textSpans(view: BidiRowView, column: number): HTMLElement[] {
  return view.spansByColumn[column] ?? []
}

export function paintBidiRows(
  terminal: Terminal,
  core: BidiCore,
  root: HTMLElement,
  views: Iterable<BidiRowView>,
  painter: BidiCellPainter,
  start = 0,
  end = terminal.rows - 1
): void {
  const buffer = terminal.buffer.active
  const document = root.ownerDocument
  const { width: cellWidth, height: cellHeight } = core._renderService.dimensions.css.cell
  for (const view of views) {
    const row = view.row.row - buffer.viewportY
    if (row < start || row > end) {
      continue
    }
    view.element.style.top = `${row * cellHeight}px`
    const backgrounds = document.createDocumentFragment()
    for (const cell of view.row.cells) {
      const box = view.row.boxesByColumn[cell.column]
      if (!box) {
        continue
      }
      const paint = painter.cellPaint(cell, view.row.row)
      if (paint.background !== 'transparent') {
        const background = document.createElement('span')
        background.style.cssText = `position:absolute;top:0;height:100%;left:${box.left * cellWidth}px;width:${Math.max(0, box.right - box.left) * cellWidth}px;background:${paint.background}`
        backgrounds.appendChild(background)
      }
      for (const span of textSpans(view, cell.column)) {
        painter.styleText(span, paint)
      }
    }
    for (const cell of view.trailing) {
      const paint = painter.cellPaint(cell, view.row.row)
      if (paint.background === 'transparent') {
        continue
      }
      const background = document.createElement('span')
      const left = view.row.boxesByColumn[cell.column]?.left ?? cell.column
      background.style.cssText = `position:absolute;top:0;height:100%;left:${left * cellWidth}px;width:${cellWidth}px;background:${paint.background}`
      backgrounds.appendChild(background)
    }
    view.backgrounds.replaceChildren(backgrounds)
    paintBidiCursor(terminal, core, root, view)
  }
}

export function paintBidiDecorations(
  terminal: Terminal,
  core: BidiCore,
  root: HTMLElement,
  rows: Map<number, BidiRow>
): void {
  for (const element of root.querySelectorAll('[data-bidi-decoration]')) {
    element.remove()
  }
  if (terminal.buffer.active.type !== 'normal') {
    return
  }
  const { width: cellWidth, height: cellHeight } = core._renderService.dimensions.css.cell
  for (const decoration of core._decorationService.decorations) {
    if (!decoration.element) {
      continue
    }
    const start =
      decoration.options.anchor === 'right'
        ? terminal.cols - (decoration.options.x ?? 0) - (decoration.options.width ?? 1)
        : (decoration.options.x ?? 0)
    const end = start + (decoration.options.width ?? 1)
    for (
      let row = decoration.marker.line;
      row < decoration.marker.line + (decoration.options.height ?? 1);
      row++
    ) {
      const layout = rows.get(row)
      if (!layout) {
        continue
      }
      const intervals = layout.boxes
        .filter((box) => box.column < end && box.column + box.width > start)
        .sort((a, b) => a.left - b.left)
      const merged: { left: number; right: number }[] = []
      for (const box of intervals) {
        // Chrome 74 WebViews do not implement Array.prototype.at.
        // eslint-disable-next-line unicorn/prefer-at
        const previous = merged[merged.length - 1]
        if (previous && box.left <= previous.right + 0.001) {
          previous.right = Math.max(previous.right, box.right)
        } else {
          merged.push({ left: box.left, right: box.right })
        }
      }
      for (const interval of merged) {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: cloneNode preserves the source HTMLElement's type.
        const element = decoration.element.cloneNode(true) as HTMLElement
        element.dataset.bidiDecoration = ''
        element.style.position = 'absolute'
        element.style.display = 'block'
        element.style.left = `${interval.left * cellWidth}px`
        element.style.right = 'auto'
        element.style.top = `${(row - terminal.buffer.active.viewportY) * cellHeight}px`
        element.style.width = `${(interval.right - interval.left) * cellWidth}px`
        element.style.height = `${cellHeight}px`
        root.appendChild(element)
      }
    }
  }
}

function paintBidiCursor(
  terminal: Terminal,
  core: BidiCore,
  root: HTMLElement,
  view: BidiRowView
): void {
  view.element.querySelector('[data-bidi-cursor]')?.remove()
  const buffer = terminal.buffer.active
  const blink = core._renderService._renderer.value?._cursorBlinkStateManager
  const visible = blink?.value?.isCursorVisible ?? blink?.isCursorVisible ?? true
  if (
    view.row.row !== buffer.baseY + buffer.cursorY ||
    core.coreService.isCursorHidden ||
    !core.coreService.isCursorInitialized ||
    !visible
  ) {
    return
  }
  const { width: cellWidth, height: cellHeight } = core._renderService.dimensions.css.cell
  const column = Math.min(buffer.cursorX, terminal.cols - 1)
  const box = view.row.boxesByColumn[column]
  const left = box?.left ?? column
  const width = Math.max((box ? box.right - box.left : 1) * cellWidth, 1)
  const cursor = root.ownerDocument.createElement('span')
  cursor.dataset.bidiCursor = ''
  const focused = core._coreBrowserService.isFocused
  const style = focused
    ? (core.coreService.decPrivateModes.cursorStyle ?? terminal.options.cursorStyle)
    : terminal.options.cursorInactiveStyle
  const color = core._themeService.colors.cursor.css
  cursor.style.cssText = `position:absolute;pointer-events:none;top:0;left:${left * cellWidth}px;width:${width}px;height:${cellHeight}px;box-sizing:border-box`
  if (
    focused &&
    !blink?.value &&
    !blink?._isIdlePaused &&
    (core.coreService.decPrivateModes.cursorBlink ?? terminal.options.cursorBlink)
  ) {
    cursor.style.animation = 'orca-bidi-cursor-blink 1s step-end infinite'
  }
  if (style === 'none') {
    return
  }
  if (style === 'bar') {
    cursor.style.left = `${(box?.rtl ? box.right : left) * cellWidth}px`
    cursor.style.width = `${terminal.options.cursorWidth ?? 1}px`
    cursor.style.background = color
  } else if (style === 'underline') {
    cursor.style.borderBottom = `1px solid ${color}`
  } else if (style === 'outline' || !focused) {
    cursor.style.border = `1px solid ${color}`
  } else {
    cursor.style.background = color
    for (const span of textSpans(view, box?.column ?? column)) {
      span.style.color = core._themeService.colors.cursorAccent.css
    }
  }
  view.element.insertBefore(cursor, view.text)
}
