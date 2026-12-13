import type { IDisposable, Terminal } from '@xterm/xterm'
import { edgeBidiRow, hitBidiRow, type BidiCellBox } from './terminal-bidi-layout'
import type { BidiCore } from './terminal-bidi-types'
import { BidiCellPainter } from './terminal-bidi-cell-paint'
import { paintBidiDecorations, paintBidiRows } from './terminal-bidi-layer-paint'
import { installBidiCoreHooks } from './terminal-bidi-core-hooks'
import { BidiViewportLayout } from './terminal-bidi-viewport-layout'

const STORAGE_KEY = 'orca.experimental.terminalBidi'
const instances = new WeakMap<object, ExperimentalTerminalBidiAddon>()

/** Enabled by default in the renderer. The URL override also works in local reproductions. */
export function isExperimentalTerminalBidiEnabled(): boolean {
  if (typeof window === 'undefined') {
    return false
  }
  const override = new URLSearchParams(window.location.search).get('experimentalTerminalBidi')
  if (override === '0' || override === '1') {
    return override === '1'
  }
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

export function terminalBidiGeometry(terminal: unknown): ExperimentalTerminalBidiAddon | undefined {
  return typeof terminal === 'object' && terminal !== null ? instances.get(terminal) : undefined
}

export function installExperimentalTerminalBidi(terminal: Pick<Terminal, 'loadAddon'>): void {
  if (isExperimentalTerminalBidiEnabled() && !instances.has(terminal)) {
    terminal.loadAddon(new ExperimentalTerminalBidiAddon())
  }
}

/** Pinned private adapter for xterm 6.1.0-beta.340; never modifies buffer order or terminal dimensions. */
export class ExperimentalTerminalBidiAddon implements IDisposable {
  private terminal!: Terminal
  private core!: BidiCore
  private root!: HTMLElement
  private viewport!: BidiViewportLayout
  private releaseCoreHooks: (() => void) | undefined
  private originalMasks = new Map<HTMLElement, { mask: string; webkit: string }>()
  private mask: string | undefined
  private rendering = false
  private disposed = false
  private paintQueued = false
  private needsPaint = false
  private painter!: BidiCellPainter

  public activate(terminal: Terminal): void {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: The pinned xterm Terminal owns a private CoreBrowserTerminal with this shape, and activation checks for its render service.
    const internals = terminal as Terminal & { _core?: BidiCore }
    if (!terminal.element || !internals._core?._renderService) {
      throw new Error('Experimental BiDi requires an opened xterm 6.1.0-beta.340 terminal')
    }
    this.terminal = terminal
    this.core = internals._core
    this.painter = new BidiCellPainter(terminal, this.core)
    const { _renderService: render, _mouseCoordsService: mouse } = this.core
    if (!render._renderer?.value || !mouse?.getCoords || !this.core._decorationService) {
      throw new Error('Experimental BiDi: incompatible xterm private API; experiment not installed')
    }
    instances.set(terminal, this)
    this.core._inputHandler.experimentalBidi = true
    this.root = terminal.element.ownerDocument.createElement('div')
    this.root.className = 'orca-experimental-bidi'
    this.root.setAttribute('aria-hidden', 'true')
    this.root.style.cssText =
      'position:absolute;inset:0;pointer-events:none;z-index:3;overflow:hidden;user-select:none'
    const style = terminal.element.ownerDocument.createElement('style')
    style.textContent = '@keyframes orca-bidi-cursor-blink{50%{opacity:0}}'
    this.root.appendChild(style)
    this.core.screenElement.appendChild(this.root)
    this.viewport = new BidiViewportLayout(terminal, this.core, this.root, this.painter)
    this.releaseCoreHooks = installBidiCoreHooks(terminal, this.core, {
      invalidate: () => this.viewport.invalidate(),
      schedule: () => this.schedule(),
      prepare: () => this.prepareLayout(),
      paint: (start, end) => this.paint(start, end),
      paintDecorations: () => {
        if (!this.core.coreService.decPrivateModes.synchronizedOutput) {
          paintBidiDecorations(this.terminal, this.core, this.root, this.viewport.rows)
        }
      },
      rendererChanged: (active) => {
        this.root.hidden = !active
        this.restoreMasks()
        this.viewport.invalidate()
      },
      isProjectedViewportRow: (row) =>
        this.viewport.rows.has(this.terminal.buffer.active.viewportY + row),
      syncComposition: () => this.syncComposition(),
      visualToLogical: (row, column, boundary) => this.visualToLogical(row, column, boundary)
    })
    this.paint()
  }

  private schedule(): void {
    if (this.disposed || !this.core._renderService._renderer.value) {
      return
    }
    this.needsPaint = true
    if (this.paintQueued) {
      return
    }
    this.paintQueued = true
    // xterm drains its refresh callbacks after drawing, even if it has no rows to draw.
    this.core._renderService.addRefreshCallback(() => {
      this.paintQueued = false
      if (this.needsPaint) {
        this.paint()
      }
    })
  }

  private prepareLayout(): boolean {
    if (
      this.rendering ||
      this.disposed ||
      !this.core._renderService._renderer.value ||
      !this.viewport.update()
    ) {
      return false
    }
    this.mask = undefined
    return true
  }

  private get cellWidth(): number {
    return this.core._renderService.dimensions.css.cell.width
  }
  private get cellHeight(): number {
    return this.core._renderService.dimensions.css.cell.height
  }

  public visualToLogical(absoluteRow: number, visualColumn: number, boundary = false): number {
    this.ensureLayout()
    const row = this.viewport.rows.get(absoluteRow)
    const column = row
      ? hitBidiRow(row, visualColumn, boundary)
      : boundary
        ? Math.round(visualColumn)
        : Math.floor(visualColumn)
    return Math.max(0, Math.min(column, this.terminal.cols - (boundary ? 0 : 1)))
  }

  public logicalToVisual(
    absoluteRow: number,
    logicalColumn: number,
    edge: 'start' | 'end' = 'start'
  ): number {
    this.ensureLayout()
    const row = this.viewport.rows.get(absoluteRow)
    return row ? edgeBidiRow(row, logicalColumn, edge) : logicalColumn + (edge === 'end' ? 1 : 0)
  }

  public cellBoxes(absoluteRow: number): readonly BidiCellBox[] | undefined {
    this.ensureLayout()
    return this.viewport.rows.get(absoluteRow)?.boxes
  }

  private ensureLayout(): void {
    if (!this.core.coreService.decPrivateModes.synchronizedOutput && this.prepareLayout()) {
      this.schedule()
    }
  }

  private paint(start?: number, end?: number): void {
    if (
      this.rendering ||
      this.disposed ||
      !this.core._renderService._renderer.value ||
      this.core.coreService.decPrivateModes.synchronizedOutput
    ) {
      return
    }
    this.prepareLayout()
    const paintAllRows = this.needsPaint || this.mask === undefined
    this.needsPaint = false
    this.rendering = true
    try {
      paintBidiRows(
        this.terminal,
        this.core,
        this.root,
        this.viewport.views.values(),
        this.painter,
        paintAllRows ? undefined : start,
        paintAllRows ? undefined : end
      )
      this.maskUnderlyingRows()
      paintBidiDecorations(this.terminal, this.core, this.root, this.viewport.rows)
      this.syncComposition()
    } finally {
      this.rendering = false
    }
  }

  private maskUnderlyingRows(): void {
    if (this.mask === undefined) {
      const height = this.cellHeight
      const viewport = this.terminal.buffer.active.viewportY
      const indices = [...this.viewport.rows.keys()]
        .map((row) => row - viewport)
        .sort((a, b) => a - b)
      const stops = ['black 0px']
      for (const row of indices) {
        stops.push(
          `black ${row * height}px`,
          `transparent ${row * height}px`,
          `transparent ${(row + 1) * height}px`,
          `black ${(row + 1) * height}px`
        )
      }
      stops.push(`black ${this.terminal.rows * height}px`)
      this.mask = indices.length ? `linear-gradient(to bottom, ${stops.join(',')})` : ''
    }
    if (!this.mask) {
      this.restoreMasks()
      return
    }
    for (const [element, original] of this.originalMasks) {
      if (element.parentElement !== this.core.screenElement) {
        element.style.maskImage = original.mask
        element.style.webkitMaskImage = original.webkit
        this.originalMasks.delete(element)
      }
    }
    for (const element of this.core.screenElement.querySelectorAll<HTMLElement>(
      ':scope > canvas, :scope > .xterm-rows, :scope > .xterm-selection, :scope > .xterm-decoration-container'
    )) {
      if (!this.originalMasks.has(element)) {
        this.originalMasks.set(element, {
          mask: element.style.maskImage,
          webkit: element.style.webkitMaskImage
        })
      }
      if (element.style.maskImage !== this.mask) {
        element.style.maskImage = this.mask
        element.style.webkitMaskImage = this.mask
      }
    }
  }

  private restoreMasks(): void {
    for (const [element, original] of this.originalMasks) {
      element.style.maskImage = original.mask
      element.style.webkitMaskImage = original.webkit
    }
    this.originalMasks.clear()
  }

  private syncComposition(): void {
    if (!this.terminal.textarea) {
      return
    }
    const buffer = this.terminal.buffer.active
    const row = this.viewport.rows.get(buffer.baseY + buffer.cursorY)
    if (!row) {
      return
    }
    const column = Math.min(buffer.cursorX, this.terminal.cols - 1)
    const visual = edgeBidiRow(row, column, 'start') * this.cellWidth
    const view = this.terminal.element?.querySelector<HTMLElement>('.composition-view')
    if (view?.classList.contains('active')) {
      const previous = Number.parseFloat(view.style.left) || 0
      const textareaLeft = Number.parseFloat(this.terminal.textarea.style.left) || 0
      view.style.left = `${visual}px`
      this.terminal.textarea.style.left = `${visual + textareaLeft - previous}px`
      view.style.maxWidth = `${Math.max(0, this.terminal.cols * this.cellWidth - visual)}px`
    } else {
      this.terminal.textarea.style.left = `${visual}px`
    }
  }

  public dispose(): void {
    if (this.disposed || !this.root) {
      return
    }
    this.disposed = true
    this.needsPaint = false
    this.releaseCoreHooks?.()
    this.restoreMasks()
    this.core._inputHandler.experimentalBidi = false
    instances.delete(this.terminal)
    this.root.remove()
    this.viewport.clear()
  }
}
