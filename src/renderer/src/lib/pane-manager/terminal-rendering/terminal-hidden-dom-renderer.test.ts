// @vitest-environment happy-dom
import { Terminal } from '@xterm/xterm'
import { expect, it, vi } from 'vitest'
import { ExperimentalTerminalBidiAddon } from '../../../../../shared/terminal/bidi/terminal-bidi-addon'
import {
  detachHiddenDomRenderer,
  restoreDomRendererIfMissing
} from './terminal-hidden-dom-renderer'

it('projects mixed-direction output after a hidden BiDi terminal recreates its DOM renderer', async () => {
  // Happy DOM does not provide the canvas font metrics xterm uses to open its DOM renderer.
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: xterm only calls measureText on this context.
  const canvas = vi.spyOn(OffscreenCanvas.prototype, 'getContext').mockReturnValue({
    measureText: () => ({ width: 8, fontBoundingBoxAscent: 10, fontBoundingBoxDescent: 4 })
  } as unknown as OffscreenCanvasRenderingContext2D)
  const terminal = new Terminal({ cols: 40, rows: 4, allowProposedApi: true })
  const container = document.createElement('div')
  document.body.appendChild(container)
  try {
    terminal.open(container)
    const bidi = new ExperimentalTerminalBidiAddon()
    terminal.loadAddon(bidi)
    const write = (data: string) => new Promise<void>((done) => terminal.write(data, done))
    await write('سلام دنیا abc 123')
    const original = container.querySelector<HTMLElement>('.xterm-rows')!
    await expect.poll(() => original.style.maskImage).toContain('linear-gradient')

    detachHiddenDomRenderer(terminal)
    expect(container.querySelector('.xterm-rows')).toBeNull()
    expect(original.style.maskImage).toBe('')
    expect(container.querySelector<HTMLElement>('.orca-experimental-bidi')?.hidden).toBe(true)
    await write('\r\nبه‌روزرسانی\r\n')

    restoreDomRendererIfMissing(terminal)
    const restored = container.querySelector<HTMLElement>('.xterm-rows')!
    expect(restored).not.toBe(original)
    await expect.poll(() => restored.style.maskImage).toContain('linear-gradient')
    await expect
      .poll(() =>
        Array.from(
          container.querySelectorAll<HTMLElement>('.orca-experimental-bidi [data-bidi-row] span'),
          (span) => `${span.style.direction}:${span.textContent?.trim()}`
        )
      )
      .toEqual(expect.arrayContaining(['rtl:سلام دنیا', 'ltr:abc 123', 'rtl:به‌روزرسانی']))
    terminal.select(0, 0, 4)
    expect(terminal.getSelection()).toBe('سلام')
    terminal.clearSelection()
    await expect
      .poll(() => container.querySelector('.xterm-selection')?.hasChildNodes())
      .toBe(false)
    const projected = () => container.querySelector('[data-bidi-row]')?.textContent
    await write('\x1b[?2026h\x1b[H\x1b[2Kگزارش')
    terminal.select(0, 0, 2)
    await expect.poll(() => container.querySelector('.xterm-selection')?.hasChildNodes()).toBe(true)
    expect(projected()).toContain('سلام')
    await write('\x1b[?2026l')
    await expect.poll(projected).toContain('گزارش')
    bidi.dispose()
    expect(restored.style.maskImage).toBe('')
  } finally {
    terminal.dispose()
    container.remove()
    canvas.mockRestore()
  }
})

it('can dispose a terminal after xterm rejects early BiDi activation', () => {
  const terminal = new Terminal()
  expect(() => terminal.loadAddon(new ExperimentalTerminalBidiAddon())).toThrow(/opened xterm/)
  expect(() => terminal.dispose()).not.toThrow()
})
