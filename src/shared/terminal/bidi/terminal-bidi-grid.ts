import type { IDisposable, IMarker, Terminal } from '@xterm/xterm'
import type { BidiCore } from './terminal-bidi-types'

type GridTerminal = Pick<Terminal, 'buffer' | 'cols' | 'parser' | 'registerMarker' | 'rows'>

function cursorIndex(parameter: number | number[] | undefined, size: number): number {
  return typeof parameter === 'number' ? Math.min(Math.max(parameter, 1), size) - 1 : 0
}

export class BidiGridRows implements IDisposable {
  private readonly markers = new Set<IMarker>()
  private readonly markersByIndex = new Map<number, IMarker>()
  private readonly handlers: IDisposable[]
  private readonly restorePrint: () => void
  private address: { buffer: Terminal['buffer']['active']; row: number; column: number } | undefined

  public constructor(
    private readonly terminal: GridTerminal,
    input: Pick<BidiCore['_inputHandler'], 'print'>,
    private readonly invalidate: () => void
  ) {
    const parser = terminal.parser
    this.handlers = [
      // Absolute positioning denotes a grid row. Relative vertical moves are also used
      // by inline transcript painters to advance between prose rows.
      ...['H', 'f'].map((final) =>
        parser.registerCsiHandler({ final }, ([row, column]) => {
          this.position(cursorIndex(row, terminal.rows), cursorIndex(column, terminal.cols))
          return false
        })
      ),
      parser.registerCsiHandler({ final: 'd' }, ([row]) => {
        this.position(cursorIndex(row, terminal.rows), terminal.buffer.active.cursorX)
        return false
      }),
      ...['G', '`'].map((final) =>
        parser.registerCsiHandler({ final }, ([column]) => {
          this.position(terminal.buffer.active.cursorY, cursorIndex(column, terminal.cols))
          return false
        })
      ),
      parser.registerOscHandler(133, (data) => {
        if (data === 'A' || data.startsWith('A;')) {
          this.mark(terminal.buffer.active.cursorY)
        }
        return false
      })
    ]
    // A cursor-only restore at the end of serialized output must not pin a prose row.
    const print = input.print
    input.print = (data, start, end) => {
      const address = this.address
      this.address = undefined
      if (address) {
        const buffer = terminal.buffer.active
        if (
          address.buffer === buffer &&
          address.row === buffer.baseY + buffer.cursorY &&
          address.column === buffer.cursorX
        ) {
          this.mark(buffer.cursorY)
        }
      }
      print.call(input, data, start, end)
    }
    this.restorePrint = () => {
      input.print = print
    }
  }

  private position(row: number, column: number): void {
    const buffer = this.terminal.buffer.active
    // Replay can restore the current cursor in place before live output continues.
    if (row !== buffer.cursorY || column !== buffer.cursorX) {
      this.address = { buffer, row: buffer.baseY + row, column }
    }
  }

  private mark(viewportRow: number): void {
    const buffer = this.terminal.buffer.active
    if (buffer.type !== 'normal') {
      return
    }
    const absoluteRow = buffer.baseY + viewportRow
    if (this.markersByIndex.get(absoluteRow)?.line === absoluteRow) {
      return
    }
    const marker = this.terminal.registerMarker(viewportRow - buffer.cursorY)
    if (marker) {
      this.markers.add(marker)
      this.markersByIndex.set(absoluteRow, marker)
      marker.onDispose(() => {
        this.markers.delete(marker)
        if (this.markersByIndex.get(absoluteRow) === marker) {
          this.markersByIndex.delete(absoluteRow)
        }
        this.invalidate()
      })
      this.invalidate()
    }
  }

  public pinnedRows(): Set<number> {
    // xterm maintains marker positions through scrollback trimming and reflow.
    return new Set(Array.from(this.markers, (marker) => marker.line))
  }

  public dispose(): void {
    this.restorePrint()
    for (const handler of this.handlers) {
      handler.dispose()
    }
    for (const marker of this.markers) {
      marker.dispose()
    }
  }
}
