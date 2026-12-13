import type { IDisposable, Terminal } from '@xterm/xterm'
import type { BidiCore, BidiGlyphRenderer, BidiRenderer } from './terminal-bidi-types'

type BidiCallbacks = {
  invalidate: () => void
  schedule: () => void
  prepare: () => void
  paint: (start?: number, end?: number) => void
  paintDecorations: () => void
  rendererChanged: (active: boolean) => void
  isProjectedViewportRow: (row: number) => boolean
  syncComposition: () => void
  visualToLogical: (row: number, column: number, boundary: boolean) => number
}

/** Hook the pinned core once, including each replacement renderer and redraw-only selection frames. */
export function installBidiCoreHooks(
  terminal: Terminal,
  core: BidiCore,
  callbacks: BidiCallbacks
): () => void {
  const restore: (() => void)[] = []
  const subscriptions: IDisposable[] = []
  let releaseRenderer: (() => void) | undefined
  const { _renderService: render, _mouseCoordsService: mouse } = core
  const invalidateAndSchedule = () => {
    callbacks.invalidate()
    callbacks.schedule()
  }
  const input = core._inputHandler
  const originalParse = input.parse
  input.parse = (data, promiseResult) => {
    // Some writes render inside parsing or their completion callback, before onWriteParsed.
    callbacks.invalidate()
    try {
      return originalParse.call(input, data, promiseResult)
    } finally {
      // If parsing consumed the invalidation in an inline redraw, later mutations may follow it.
      invalidateAndSchedule()
    }
  }
  const originalClear = core.clear
  core.clear = () => {
    callbacks.invalidate()
    originalClear.call(core)
  }
  restore.push(() => {
    core.clear = originalClear
    input.parse = originalParse
  })
  const hookRenderer = (renderer: BidiRenderer) => {
    const originalRender = renderer.renderRows
    let glyphRenderer: BidiGlyphRenderer | undefined
    let originalGlyphRender: BidiGlyphRenderer['render'] | undefined
    let savedLengths = new Uint32Array(0)
    let renderCount = 0
    const restoreGlyph = () => {
      if (glyphRenderer && originalGlyphRender) {
        glyphRenderer.render = originalGlyphRender
      }
      glyphRenderer = undefined
      originalGlyphRender = undefined
    }
    const hookGlyph = () => {
      const holder = renderer._glyphRenderer
      if (holder === undefined) {
        restoreGlyph()
        return
      }
      if (!holder || typeof holder !== 'object' || !('value' in holder)) {
        throw new Error('Experimental BiDi: incompatible xterm WebGL glyph renderer')
      }
      if (holder.value === undefined) {
        restoreGlyph()
        return
      }
      if (!holder.value || typeof holder.value.render !== 'function') {
        throw new Error('Experimental BiDi: incompatible xterm WebGL glyph renderer')
      }
      const glyph = holder.value
      if (glyph === glyphRenderer) {
        return
      }
      restoreGlyph()
      glyphRenderer = glyph
      const original = glyph.render
      originalGlyphRender = original
      glyph.render = (model) => {
        if (!model || !(model.lineLengths instanceof Uint32Array)) {
          throw new Error('Experimental BiDi: incompatible xterm WebGL glyph model')
        }
        const lengths = model.lineLengths
        if (savedLengths.length < lengths.length) {
          savedLengths = new Uint32Array(lengths.length)
        }
        savedLengths.set(lengths)
        try {
          for (let row = 0; row < lengths.length; row++) {
            if (callbacks.isProjectedViewportRow(row)) {
              lengths[row] = 0
            }
          }
          original.call(glyph, model)
        } finally {
          for (let row = 0; row < lengths.length; row++) {
            lengths[row] = savedLengths[row]
          }
        }
      }
    }
    renderer.renderRows = (start, end) => {
      // DOM selection redraws bypass xterm's synchronized refresh queue.
      if (core.coreService.decPrivateModes.synchronizedOutput) {
        return
      }
      callbacks.prepare()
      hookGlyph()
      const buffer = terminal.buffer.active
      const hidden = core.coreService.isCursorHidden
      // WebGL paints the block into cell backgrounds independently of its glyph draw list.
      core.coreService.isCursorHidden =
        hidden || callbacks.isProjectedViewportRow(buffer.baseY + buffer.cursorY - buffer.viewportY)
      try {
        originalRender.call(renderer, start, end)
      } finally {
        core.coreService.isCursorHidden = hidden
      }
      callbacks.paint(start, end)
      renderCount++
    }
    const originalSelection = renderer.handleSelectionChanged
    renderer.handleSelectionChanged = (start, end, column) => {
      const previousRender = renderCount
      originalSelection.call(renderer, start, end, column)
      if (renderCount === previousRender) {
        callbacks.paint()
      }
    }
    return () => {
      restoreGlyph()
      renderer.renderRows = originalRender
      renderer.handleSelectionChanged = originalSelection
    }
  }
  const originalSetRenderer = render.setRenderer
  render.setRenderer = (renderer) => {
    if (renderer !== render._renderer.value) {
      releaseRenderer?.()
      callbacks.rendererChanged(renderer !== undefined)
      releaseRenderer = renderer && hookRenderer(renderer)
    }
    originalSetRenderer.call(render, renderer)
    if (renderer) {
      callbacks.schedule()
    }
  }
  restore.push(() => {
    releaseRenderer?.()
    render.setRenderer = originalSetRenderer
  })
  if (render._renderer.value) {
    releaseRenderer = hookRenderer(render._renderer.value)
  }
  const originalCoords = mouse.getCoords
  mouse.getCoords = (event, element, cols, rows, selection) => {
    const coords = originalCoords.call(mouse, event, element, cols, rows, selection)
    if (!coords) {
      return coords
    }
    const screen = core.screenElement.getBoundingClientRect()
    const visual = ((event.clientX - screen.left) / screen.width) * cols
    const absoluteRow = coords[1] - 1 + terminal.buffer.active.viewportY
    coords[0] = callbacks.visualToLogical(absoluteRow, visual, !!selection) + 1
    return coords
  }
  restore.push(() => {
    mouse.getCoords = originalCoords
  })
  const originalSync = core._syncTextArea
  core._syncTextArea = () => {
    originalSync.call(core)
    callbacks.syncComposition()
  }
  restore.push(() => {
    core._syncTextArea = originalSync
  })
  const composition = core._compositionHelper
  if (composition) {
    const originalUpdate = composition.updateCompositionElements
    composition.updateCompositionElements = (dontRecurse) => {
      originalUpdate.call(composition, dontRecurse)
      callbacks.syncComposition()
    }
    restore.push(() => {
      composition.updateCompositionElements = originalUpdate
    })
  }
  const hasDecorationChanges = (records: MutationRecord[]) =>
    records.some(
      (record) =>
        record.target instanceof Element &&
        record.target.closest('.xterm-decoration-container') &&
        (record.type === 'childList' ||
          !record.target.classList.contains('xterm-decoration-container'))
    )
  const observer = new MutationObserver((records) => {
    if (hasDecorationChanges(records)) {
      callbacks.schedule()
    }
  })
  observer.observe(core.screenElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'style']
  })
  restore.push(() => observer.disconnect())
  subscriptions.push(
    terminal.buffer.onBufferChange(invalidateAndSchedule),
    terminal.onResize(callbacks.schedule),
    terminal.onScroll(callbacks.schedule),
    terminal.onSelectionChange(callbacks.schedule),
    render.onDimensionsChange(callbacks.schedule),
    render.onRender(() => {
      // The native viewport event can update decoration elements after renderRows returns.
      if (hasDecorationChanges(observer.takeRecords())) {
        callbacks.paintDecorations()
      }
    }),
    core.optionsService.onOptionChange(callbacks.schedule),
    core._themeService.onChangeColors(callbacks.schedule),
    core._decorationService.onDecorationRegistered(callbacks.schedule),
    core._decorationService.onDecorationRemoved(callbacks.schedule)
  )
  if (core.linkifier) {
    subscriptions.push(
      core.linkifier.onShowLinkUnderline(callbacks.schedule),
      core.linkifier.onHideLinkUnderline(callbacks.schedule)
    )
  }
  terminal.element!.addEventListener('focusin', callbacks.schedule)
  terminal.element!.addEventListener('focusout', callbacks.schedule)
  restore.push(() => {
    terminal.element?.removeEventListener('focusin', callbacks.schedule)
    terminal.element?.removeEventListener('focusout', callbacks.schedule)
  })
  const fonts = terminal.element!.ownerDocument.fonts
  fonts?.addEventListener('loadingdone', invalidateAndSchedule)
  restore.push(() => fonts?.removeEventListener('loadingdone', invalidateAndSchedule))
  return () => {
    for (const subscription of subscriptions) {
      subscription.dispose()
    }
    for (let index = restore.length - 1; index >= 0; index--) {
      restore[index]()
    }
  }
}
