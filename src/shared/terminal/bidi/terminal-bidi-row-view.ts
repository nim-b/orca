import type { Terminal } from '@xterm/xterm'
import type { BidiCell, BidiCellBox, BidiRow, BidiRun } from './terminal-bidi-layout'
import type { BidiCore, BidiRowView } from './terminal-bidi-types'
import type { BidiCellPainter } from './terminal-bidi-cell-paint'

type RunView = { row: BidiRow; run: BidiRun; element: HTMLElement; scale: number }

export function createBidiRowViews(
  terminal: Terminal,
  core: BidiCore,
  root: HTMLElement,
  rows: Iterable<BidiRow>,
  painter: BidiCellPainter
): BidiRowView[] {
  const document = root.ownerDocument
  const pending = document.createDocumentFragment()
  const views: BidiRowView[] = []
  const runs: RunView[] = []
  const { width: cellWidth, height: cellHeight } = core._renderService.dimensions.css.cell
  const options = terminal.options
  const buffer = terminal.buffer.active
  for (const row of rows) {
    const element = document.createElement('div')
    element.style.cssText = 'position:absolute;left:0;right:0;overflow:hidden'
    element.style.height = `${cellHeight}px`
    element.dataset.bidiRow = String(row.row)
    const backgrounds = document.createElement('div')
    const text = document.createElement('div')
    text.style.cssText = 'position:absolute;inset:0;white-space:pre;font-kerning:none'
    text.style.fontFamily = options.fontFamily ?? 'monospace'
    text.style.fontSize = `${options.fontSize ?? 15}px`
    text.style.lineHeight = `${cellHeight}px`
    const spansByColumn: BidiRowView['spansByColumn'] = []
    for (const run of row.runs) {
      const container = document.createElement('span')
      container.style.cssText = `position:absolute;white-space:pre;display:inline-block;direction:${run.level & 1 ? 'rtl' : 'ltr'};unicode-bidi:bidi-override;transform-origin:0 0;left:${run.column * cellWidth}px`
      for (const fragment of run.fragments) {
        const span = document.createElement('span')
        span.textContent = fragment.text
        painter.styleText(span, painter.cellPaint(fragment.cell, row.row))
        container.appendChild(span)
        ;(spansByColumn[fragment.cell.column] ??= []).push(span)
      }
      text.appendChild(container)
      runs.push({ row, run, element: container, scale: 1 })
    }
    const trailing: BidiCell[] = []
    const line = buffer.getLine(row.row)
    for (let column = row.width; column < terminal.cols; column++) {
      const cell = line?.getCell(column)
      if (cell) {
        trailing.push({ column, width: 1, cell, text: ' ', offset: 0 })
      }
    }
    element.append(backgrounds, text)
    pending.appendChild(element)
    views.push({ element, backgrounds, text, spansByColumn, row, trailing })
  }
  if (!views.length) {
    return views
  }

  // Attach the styled runs together and read all native bounds before writing any transforms.
  root.appendChild(pending)
  // During reveal, xterm can update cols before resizing the screen element.
  const screen = core.screenElement
  const screenScale = screen.getBoundingClientRect().width / screen.offsetWidth
  const ancestorScale = screenScale > 0 ? screenScale : 1
  const range = document.createRange()
  for (const runView of runs) {
    measureRun(runView, range, cellWidth, ancestorScale)
  }
  for (const { element, scale } of runs) {
    element.style.transform = `scaleX(${scale})`
  }
  for (const { row } of views) {
    splitLigatureBoxes(row)
    if (row.paddingEnd !== undefined) {
      // Keep the original trailing cells in the gap, with the first blank beside the body.
      for (let column = row.width; column < terminal.cols; column++) {
        const right = row.paddingEnd - (column - row.width)
        const box = { column, width: 1, left: right - 1, right, rtl: true }
        row.boxes.push(box)
        row.boxesByColumn[column] = box
      }
    }
  }
  return views
}

function measureRun(
  runView: RunView,
  range: Range,
  cellWidth: number,
  ancestorScale: number
): void {
  const { row, run, element } = runView
  const nativeBounds = element.getBoundingClientRect()
  // Client rectangles include mobile surface zoom; the CSS transform must not include it twice.
  const nativeWidth = nativeBounds.width / ancestorScale
  const target = run.width * cellWidth
  runView.scale = nativeWidth > 0 ? target / nativeWidth : 1
  const rangeScale = runView.scale / ancestorScale
  const origin = nativeBounds.left
  const rtl = !!(run.level & 1)
  for (let index = 0; index < run.fragments.length; index++) {
    const { column, width } = run.fragments[index].cell
    range.selectNodeContents(element.children[index])
    const bounds = range.getBoundingClientRect()
    const left = run.column + ((bounds.left - origin) * rangeScale) / cellWidth
    const right = run.column + ((bounds.right - origin) * rangeScale) / cellWidth
    const box = row.boxesByColumn[column]
    if (box) {
      box.left = Math.min(box.left, left)
      box.right = Math.max(box.right, right)
    } else {
      const measured = { column, width, left, right, rtl }
      row.boxes.push(measured)
      for (let offset = 0; offset < width; offset++) {
        row.boxesByColumn[column + offset] = measured
      }
    }
  }
}

function splitLigatureBoxes(row: BidiRow): void {
  const ordered: BidiCellBox[] = []
  for (const cell of row.cells) {
    const box = row.boxesByColumn[cell.column]
    if (box) {
      ordered.push(box)
    }
  }
  for (let index = 0; index < ordered.length; index++) {
    const owner = ordered[index]
    if (owner.right - owner.left <= 0.001) {
      continue
    }
    let end = index + 1
    let width = owner.width
    while (
      end < ordered.length &&
      ordered[end].rtl === owner.rtl &&
      ordered[end].right - ordered[end].left <= 0.001 &&
      Math.abs(ordered[end].left - (owner.rtl ? owner.left : owner.right)) <= 0.001
    ) {
      width += ordered[end].width
      end++
    }
    if (end === index + 1) {
      continue
    }
    // Native ligatures may give all ink to the first cell; retain distinct logical insertion stops.
    const left = owner.left
    const right = owner.right
    let consumed = 0
    for (let part = index; part < end; part++) {
      const box = ordered[part]
      const start = (consumed / width) * (right - left)
      consumed += box.width
      const stop = (consumed / width) * (right - left)
      box.left = owner.rtl ? right - stop : left + start
      box.right = owner.rtl ? right - start : left + stop
    }
    index = end - 1
  }
}
