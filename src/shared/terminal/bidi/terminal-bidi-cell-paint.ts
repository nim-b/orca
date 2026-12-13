import type { IBufferCell, ITerminalOptions, Terminal } from '@xterm/xterm'
import type { BidiCell } from './terminal-bidi-layout'
import type { BidiCellPaint, BidiCore } from './terminal-bidi-types'

/** The same logical decoration precedence as xterm: bottom, selection, top. */
export class BidiCellPainter {
  public constructor(
    private readonly terminal: Terminal,
    private readonly core: BidiCore
  ) {}

  private isSelected(column: number, row: number): boolean {
    const selection = this.core._selectionService
    const start = selection.selectionStart
    const end = selection.selectionEnd
    if (!start || !end || row < start[1] || row > end[1]) {
      return false
    }
    if (selection._activeSelectionMode === 3) {
      return column >= Math.min(start[0], end[0]) && column < Math.max(start[0], end[0])
    }
    return (row > start[1] || column >= start[0]) && (row < end[1] || column < end[0])
  }

  public cellPaint({ cell, column }: BidiCell, row: number): BidiCellPaint {
    const colors = this.core._themeService.colors
    const options = this.terminal.options
    let foreground = this.resolveColor(cell, true, options)
    let background = this.resolveColor(cell, false, options)
    if (cell.isInverse()) {
      ;[foreground, background] = [background, foreground]
    }
    if (!cell.isInverse() && cell.isBgDefault()) {
      background = 'transparent'
    } else if (
      !cell.isInverse() &&
      options.allowTransparency &&
      background === colors.background.css
    ) {
      background = 'transparent'
    }
    this.core._decorationService.forEachDecorationAtCell(column, row, undefined, (decoration) => {
      if (decoration.options.layer === 'top') {
        return
      }
      foreground = decoration.foregroundColorRGB?.css ?? foreground
      background = decoration.backgroundColorRGB?.css ?? background
    })
    if (this.isSelected(column, row)) {
      background = (
        this.core._coreBrowserService.isFocused
          ? colors.selectionBackgroundOpaque
          : colors.selectionInactiveBackgroundOpaque
      ).css
      foreground = colors.selectionForeground?.css ?? foreground
    }
    this.core._decorationService.forEachDecorationAtCell(column, row, undefined, (decoration) => {
      if (decoration.options.layer !== 'top') {
        return
      }
      foreground = decoration.foregroundColorRGB?.css ?? foreground
      background = decoration.backgroundColorRGB?.css ?? background
    })
    const lines: string[] = []
    if (cell.isUnderline() || this.isLink(column, row)) {
      lines.push('underline')
    }
    if (cell.isOverline()) {
      lines.push('overline')
    }
    if (cell.isStrikethrough()) {
      lines.push('line-through')
    }
    let underline = foreground
    if (cell.getUnderlineColor && !cell.isUnderlineColorDefault?.()) {
      const value = cell.getUnderlineColor()
      underline = cell.isUnderlineColorRGB?.()
        ? rgb(value)
        : (colors.ansi[value]?.css ?? foreground)
    }
    // Link underlines also use the raw style, which getUnderlineStyle masks on non-underlined cells.
    const extended = 'extended' in cell ? cell.extended : undefined
    const underlineStyleIndex =
      extended &&
      typeof extended === 'object' &&
      'underlineStyle' in extended &&
      typeof extended.underlineStyle === 'number'
        ? extended.underlineStyle
        : 1
    const underlineStyle =
      ['none', 'solid', 'double', 'wavy', 'dotted', 'dashed'][underlineStyleIndex] ?? 'solid'
    return {
      foreground,
      background,
      underline,
      bold: !!cell.isBold(),
      italic: !!cell.isItalic(),
      invisible: !!cell.isInvisible(),
      blink: !!cell.isBlink(),
      lines: lines.join(' '),
      underlineStyle
    }
  }

  private isLink(column: number, row: number): boolean {
    const link = this.core.linkifier?.currentLink?.link
    if (!link || link.decorations?.underline === false) {
      return false
    }
    const { start, end } = link.range
    return (
      row >= start.y - 1 &&
      row <= end.y - 1 &&
      (row > start.y - 1 || column >= start.x - 1) &&
      (row < end.y - 1 || column <= end.x - 1)
    )
  }

  private resolveColor(
    cell: IBufferCell,
    foreground: boolean,
    options: Readonly<ITerminalOptions>
  ): string {
    const colors = this.core._themeService.colors
    const mode = foreground ? cell.getFgColorMode() : cell.getBgColorMode()
    let color = foreground ? cell.getFgColor() : cell.getBgColor()
    if (mode === 0x3000000) {
      return rgb(color)
    }
    if (mode) {
      if (foreground && color < 8 && cell.isBold() && options.drawBoldTextInBrightColors) {
        color += 8
      }
      return colors.ansi[color]?.css ?? colors.foreground.css
    }
    return foreground ? colors.foreground.css : colors.background.css
  }

  public styleText(element: HTMLElement, paint: BidiCellPaint): void {
    element.style.color = paint.foreground
    element.style.fontWeight = String(
      paint.bold
        ? (this.terminal.options.fontWeightBold ?? 'bold')
        : (this.terminal.options.fontWeight ?? 'normal')
    )
    element.style.fontStyle = paint.italic ? 'italic' : 'normal'
    element.style.opacity =
      paint.invisible ||
      (paint.blink &&
        this.core._renderService._renderer.value?._textBlinkStateManager?.isBlinkOn === false)
        ? '0'
        : '1'
    element.style.textDecorationLine = paint.lines || 'none'
    element.style.textDecorationColor = paint.underline
    element.style.textDecorationStyle = paint.underlineStyle
  }
}

function rgb(value: number): string {
  return `#${(value & 0xffffff).toString(16).padStart(6, '0')}`
}
