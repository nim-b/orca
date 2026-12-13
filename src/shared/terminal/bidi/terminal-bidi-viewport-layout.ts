import type { Terminal } from '@xterm/xterm'
import type { BidiCellPainter } from './terminal-bidi-cell-paint'
import { inheritedBidiDirection } from './terminal-bidi-block-direction'
import { BidiGridRows } from './terminal-bidi-grid'
import { layoutTerminalParagraph, paragraphBounds, type BidiRow } from './terminal-bidi-layout'
import { createBidiRowViews } from './terminal-bidi-row-view'
import type { BidiCore, BidiRowView } from './terminal-bidi-types'

export class BidiViewportLayout {
  public readonly rows = new Map<number, BidiRow>()
  public readonly views = new Map<number, BidiRowView>()
  private readonly gridRows: BidiGridRows
  private invalid = true
  private cols = -1
  private rowCount = -1
  private viewport = -1
  private base = -1
  private buffer: Terminal['buffer']['active'] | undefined
  private length = -1
  private cursorRow = -1
  private cursorColumn = -1
  private cellWidth = -1
  private cellHeight = -1
  private fontFamily: Terminal['options']['fontFamily']
  private fontSize: Terminal['options']['fontSize']
  private fontWeight: Terminal['options']['fontWeight']
  private fontWeightBold: Terminal['options']['fontWeightBold']
  private scrollback: Terminal['options']['scrollback']

  public constructor(
    private readonly terminal: Terminal,
    private readonly core: BidiCore,
    private readonly root: HTMLElement,
    private readonly painter: BidiCellPainter
  ) {
    this.gridRows = new BidiGridRows(terminal, core._inputHandler, () => this.invalidate())
  }

  public invalidate(): void {
    this.invalid = true
  }

  public update(): boolean {
    // Compare live state because synchronous redraws can precede xterm's notifications.
    const buffer = this.terminal.buffer.active
    const options = this.terminal.options
    const { cols, rows } = this.terminal
    const { viewportY: viewport, baseY: base, length } = buffer
    const cursorRow = base + buffer.cursorY
    const cursorColumn = Math.min(buffer.cursorX, cols - 1)
    const { width, height } = this.core._renderService.dimensions.css.cell
    const reuse =
      !this.invalid &&
      this.cols === cols &&
      this.rowCount === rows &&
      this.base === base &&
      this.buffer === buffer &&
      this.length === length &&
      this.cursorRow === cursorRow &&
      this.cursorColumn === cursorColumn &&
      this.cellWidth === width &&
      this.cellHeight === height &&
      this.fontFamily === options.fontFamily &&
      this.fontSize === options.fontSize &&
      this.fontWeight === options.fontWeight &&
      this.fontWeightBold === options.fontWeightBold &&
      this.scrollback === options.scrollback
    if (reuse && this.viewport === viewport) {
      return false
    }
    this.rebuild(buffer, reuse)
    this.invalid = false
    this.cols = cols
    this.rowCount = rows
    this.viewport = viewport
    this.base = base
    this.buffer = buffer
    this.length = length
    this.cursorRow = cursorRow
    this.cursorColumn = cursorColumn
    this.cellWidth = width
    this.cellHeight = height
    this.fontFamily = options.fontFamily
    this.fontSize = options.fontSize
    this.fontWeight = options.fontWeight
    this.fontWeightBold = options.fontWeightBold
    this.scrollback = options.scrollback
    return true
  }

  private rebuild(buffer: Terminal['buffer']['active'], reuse: boolean): void {
    const start = buffer.viewportY
    const end = start + this.terminal.rows
    // The previous viewport also records rows found to have no BiDi projection.
    const reuseStart = Math.max(start, this.viewport)
    const reuseEnd = reuse ? Math.min(end, this.viewport + this.rowCount) : reuseStart
    for (const [row, view] of this.views) {
      if (row < reuseStart || row >= reuseEnd) {
        view.element.remove()
        this.views.delete(row)
        this.rows.delete(row)
      }
    }

    const entering: BidiRow[] = []
    const cursorRow = buffer.baseY + buffer.cursorY
    const cursorColumn = Math.min(buffer.cursorX, this.terminal.cols - 1)
    const modes = this.terminal.modes
    const flowSurface =
      buffer.type === 'normal' &&
      !modes.originMode &&
      !modes.applicationCursorKeysMode &&
      modes.mouseTrackingMode === 'none'
    const pinned = flowSurface ? this.gridRows.pinnedRows() : undefined
    const heads = new Map<number, number>()
    for (let row = start; row < end;) {
      if (row >= reuseStart && row < reuseEnd) {
        row = reuseEnd
        continue
      }
      const [first, last] = paragraphBounds(buffer, row)
      let align =
        flowSurface && !(modes.bracketedPasteMode && cursorRow >= first && cursorRow <= last)
      for (let line = first; align && pinned?.size && line <= last; line++) {
        align = !pinned.has(line)
      }
      const layouts = layoutTerminalParagraph(
        buffer,
        first,
        last,
        this.terminal.cols,
        cursorRow,
        cursorColumn,
        align,
        (from, to) => inheritedBidiDirection(buffer, first, heads, from, to)
      )
      for (const layout of layouts) {
        if (
          layout.row >= start &&
          layout.row < end &&
          (layout.row < reuseStart || layout.row >= reuseEnd)
        ) {
          entering.push(layout)
        }
      }
      row = last + 1
    }
    if (entering.length) {
      const views = createBidiRowViews(this.terminal, this.core, this.root, entering, this.painter)
      for (const view of views) {
        this.rows.set(view.row.row, view.row)
        this.views.set(view.row.row, view)
      }
    }
  }

  public clear(): void {
    this.gridRows.dispose()
    this.rows.clear()
    this.views.clear()
  }
}
