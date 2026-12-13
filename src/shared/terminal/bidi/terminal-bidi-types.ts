import type { IDisposable } from '@xterm/xterm'
import type { BidiCell, BidiRow } from './terminal-bidi-layout'

type Listener = (callback: () => void) => IDisposable
type Color = { css: string; rgba: number }
type Decoration = {
  options: { layer?: string; x?: number; width?: number; height?: number; anchor?: string }
  marker: { line: number }
  element?: HTMLElement
  backgroundColorRGB?: Color
  foregroundColorRGB?: Color
}
export type BidiGlyphModel = {
  lineLengths: Uint32Array
}
export type BidiGlyphRenderer = {
  render: (model: BidiGlyphModel) => void
}
export type BidiRenderer = {
  renderRows: (start: number, end: number) => void
  _glyphRenderer?: { value?: BidiGlyphRenderer }
  handleSelectionChanged: (
    start?: [number, number],
    end?: [number, number],
    column?: boolean
  ) => void
  _cursorBlinkStateManager?: {
    isCursorVisible?: boolean
    _isIdlePaused?: boolean
    value?: { isCursorVisible: boolean }
  }
  _textBlinkStateManager?: { isBlinkOn: boolean }
}
export type BidiCore = {
  screenElement: HTMLElement
  clear: () => void
  optionsService: { onOptionChange: Listener }
  _renderService: {
    dimensions: { css: { cell: { width: number; height: number } } }
    _renderer: { value?: BidiRenderer }
    setRenderer: (renderer: BidiRenderer | undefined) => void
    addRefreshCallback: (callback: FrameRequestCallback) => number
    onRender: Listener
    onDimensionsChange: Listener
  }
  _mouseCoordsService: {
    getCoords: (
      event: MouseEvent,
      element: HTMLElement,
      cols: number,
      rows: number,
      selection?: boolean
    ) => [number, number] | undefined
  }
  _selectionService: {
    selectionStart?: [number, number]
    selectionEnd?: [number, number]
    _activeSelectionMode?: number
  }
  _themeService: {
    colors: {
      foreground: Color
      background: Color
      cursor: Color
      cursorAccent: Color
      selectionForeground?: Color
      selectionBackgroundOpaque: Color
      selectionInactiveBackgroundOpaque: Color
      ansi: Color[]
    }
    onChangeColors: Listener
  }
  _coreBrowserService: { isFocused: boolean }
  coreService: {
    isCursorHidden: boolean
    isCursorInitialized: boolean
    decPrivateModes: { synchronizedOutput?: boolean; cursorStyle?: string; cursorBlink?: boolean }
  }
  _decorationService: {
    readonly decorations: IterableIterator<Decoration>
    forEachDecorationAtCell: (
      x: number,
      y: number,
      layer: undefined,
      callback: (decoration: Decoration) => void
    ) => void
    onDecorationRegistered: Listener
    onDecorationRemoved: Listener
  }
  linkifier?: {
    currentLink?: {
      link: {
        range: { start: { x: number; y: number }; end: { x: number; y: number } }
        decorations?: { underline: boolean }
      }
    }
    onShowLinkUnderline: Listener
    onHideLinkUnderline: Listener
  }
  _compositionHelper?: { updateCompositionElements: (dontRecurse?: boolean) => void }
  _syncTextArea: () => void
  _inputHandler: {
    experimentalBidi?: boolean
    parse: (data: string | Uint8Array, promiseResult?: boolean) => void | Promise<boolean>
    print: (data: Uint32Array, start: number, end: number) => void
  }
}
export type BidiCellPaint = {
  foreground: string
  background: string
  underline: string
  bold: boolean
  italic: boolean
  invisible: boolean
  blink: boolean
  lines: string
  underlineStyle: string
}
export type BidiRowView = {
  element: HTMLElement
  text: HTMLElement
  backgrounds: HTMLElement
  row: BidiRow
  spansByColumn: (HTMLElement[] | undefined)[]
  trailing: BidiCell[]
}
