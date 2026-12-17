import { Terminal } from '@xterm/headless'
import { afterEach, describe, expect, it } from 'vitest'
import { inheritedBidiDirection } from './terminal-bidi-block-direction'
import { BidiGridRows } from './terminal-bidi-grid'
import {
  edgeBidiRow,
  hitBidiRow,
  layoutTerminalParagraph,
  paragraphBounds,
  type BidiRow
} from './terminal-bidi-layout'
import type { BidiCore } from './terminal-bidi-types'

const terminals: Terminal[] = []

function terminal(cols: number, rows = 6): Terminal {
  const term = new Terminal({ cols, rows, allowProposedApi: true })
  terminals.push(term)
  return term
}

afterEach(() => {
  for (const term of terminals.splice(0)) {
    term.dispose()
  }
})

function write(term: Terminal, data: string): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>()
  term.write(data, resolve)
  return promise
}

function project(term: Terminal, row = 0, align = true): BidiRow[] {
  const buffer = term.buffer.active
  const [first, last] = paragraphBounds(buffer, row)
  return layoutTerminalParagraph(
    buffer,
    first,
    last,
    term.cols,
    buffer.baseY + buffer.cursorY,
    buffer.cursorX,
    align,
    (from, to) => inheritedBidiDirection(buffer, first, new Map(), from, to)
  )
}

function paintedRuns(row: BidiRow): { text: string; left: number; right: number }[] {
  return row.runs.map((run) => ({
    text: run.fragments.map((fragment) => fragment.text).join(''),
    left: run.column,
    right: run.column + run.width
  }))
}

function trackGrid(term: Terminal): BidiGridRows {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the headless fixture uses the same pinned xterm InputHandler as the addon.
  const core = (term as Terminal & { _core: Pick<BidiCore, '_inputHandler'> })._core
  return new BidiGridRows(term, core._inputHandler, () => {})
}

describe('terminal RTL anchoring', () => {
  it('keeps the transcript gutter and Latin label in place while streaming the RTL body', async () => {
    const term = terminal(36)
    await write(term, ' │ ABC سلام')
    expect(paintedRuns(project(term)[0])).toEqual([
      { text: ' │ ABC ', left: 0, right: 7 },
      { text: 'سلام', left: 32, right: 36 }
    ])

    await write(term, ' Orion دنیا  \r\n')
    expect(paintedRuns(project(term)[0])).toEqual([
      { text: ' │ ABC ', left: 0, right: 7 },
      { text: ' دنیا', left: 21, right: 26 },
      { text: 'Orion', left: 26, right: 31 },
      { text: 'سلام ', left: 31, right: 36 }
    ])
    expect(term.buffer.active.getLine(0)?.translateToString()).toBe(
      ' │ ABC سلام Orion دنیا'.padEnd(36)
    )

    await write(term, '│ ABC Build Status سلام Orion دنیا\r\n')
    expect(paintedRuns(project(term, 1)[0])[0]).toEqual({
      text: '│ ABC Build Status ',
      left: 0,
      right: 19
    })
    expect(paintedRuns(project(term, 1)[0]).at(-1)?.right).toBe(36)
  })

  it('anchors a reflowed Latin-only continuation and retains the width of a wide cell', async () => {
    const term = terminal(16)
    await write(term, 'سلام 界 Orion abcdefXYZ\r\n')
    const [first, continuation] = project(term, 1)
    expect(paintedRuns(continuation)).toEqual([{ text: 'cdefXYZ', left: 9, right: 16 }])
    expect(first.cells.find((cell) => cell.text === '界')).toMatchObject({ column: 5, width: 2 })

    term.resize(32, 6)
    const [wide] = project(term)
    expect(paintedRuns(wide).at(-1)?.right).toBe(32)
    expect(term.buffer.active.getLine(0)?.translateToString(true)).toBe('سلام 界 Orion abcdefXYZ')
  })

  it('counts a combining cell once when its characters resolve to different levels', async () => {
    const term = terminal(20)
    await write(term, 'سلام\u0600\r\n')
    const [row] = project(term)
    expect(row.cells[3].text).toBe('م\u0600')
    expect(paintedRuns(row)).toEqual([
      { text: '\u0600', left: 16, right: 17 },
      { text: 'سلام', left: 17, right: 20 }
    ])
  })

  it('keeps the column after an insert inside a wide glyph', async () => {
    const term = terminal(22)
    await write(term, 'سلام界abc\x1b[6G\x1b[@')
    const [row] = project(term)
    expect(row.cells.map(({ column }) => column)).toEqual([0, 1, 2, 3, 4, 5, 7, 8, 9])
    expect(row.cells.find(({ text }) => text === 'a')?.column).toBe(7)
  })

  it('preserves LTR prose, plain English, and an unwritten grid indent', async () => {
    const term = terminal(36)
    await write(term, 'Hello سلام Orion دنیا\r\nASCII\r\n\tسلام دنیا\r\n')
    expect(paintedRuns(project(term)[0])[0]).toMatchObject({ text: 'Hello ', left: 0 })
    expect(project(term, 1)).toEqual([])
    expect(paintedRuns(project(term, 2)[0])).toEqual([
      { text: '        ', left: 0, right: 8 },
      { text: 'سلام دنیا', left: 8, right: 17 }
    ])
  })

  it('keeps a streamed RTL row anchored after replay restores the cursor in place', async () => {
    const term = terminal(36)
    const grid = trackGrid(term)
    try {
      await write(term, '│ ABC سلام\x1b[1;11H')
      await write(term, ' \x1b]8;;https://example.invalid\x07Orion\x1b]8;;\x07 دنیا\r\n')
      expect(grid.pinnedRows()).toEqual(new Set())
      const [row] = project(term)
      expect(paintedRuns(row).at(-1)).toEqual({ text: 'سلام ', left: 31, right: 36 })
    } finally {
      grid.dispose()
    }
  })

  it('tracks Claude grid redraws without carrying alternate-screen markers into prose', async () => {
    const term = terminal(32)
    const grid = trackGrid(term)
    try {
      await write(term, '\x1b[?1049h\x1b[2dسلام\x1b[5G│README.md\x1b[?1049l')
      expect(grid.pinnedRows()).toEqual(new Set())
      await write(term, '\x1b[2dسلام\x1b[12G│README.md\x1b[3d\x1b[1Gدنیا\x1b[12G│src/app.ts')
      expect(grid.pinnedRows()).toEqual(new Set([1, 2]))
      await write(term, '\x1b[1Gگزارش\x1b]133;A;cl=prompt\x07\x1b]133;B\x07')
      expect(grid.pinnedRows()).toEqual(new Set([1, 2]))
      expect(term.buffer.active.getLine(2)?.translateToString(true)).toBe('گزارش      │src/app.ts')
    } finally {
      grid.dispose()
    }
  })

  it('keeps a replacement grid marker when the old marker leaves its row after a trim', async () => {
    const term = terminal(20, 3)
    term.options.scrollback = 1
    const grid = trackGrid(term)
    const prompt = '\x1b]133;A\x07'
    try {
      await write(term, `\r\n${prompt}سلام`)
      const [original] = term.markers
      await write(term, `\r\nA\r\nB\r\nC\x1b[1;1H${prompt}`)
      expect(grid.pinnedRows()).toEqual(new Set([0, 1]))
      original.dispose()
      await write(term, prompt)
      expect(grid.pinnedRows()).toEqual(new Set([1]))
      expect(term.markers).toHaveLength(1)
    } finally {
      grid.dispose()
    }
  })

  it('keeps selection boundaries on the logical grid before the first paint', async () => {
    const term = terminal(24)
    await write(term, 'سلام 界\r\n')
    const [row] = project(term)
    expect(hitBidiRow(row, 4.75, true)).toBe(5)
    expect(hitBidiRow(row, 4.75, false)).toBe(4)
    expect(edgeBidiRow(row, 5, 'start')).toBe(5)
    expect(edgeBidiRow(row, 5, 'end')).toBe(6)
    expect(edgeBidiRow(row, 6, 'start')).toBe(6)
  })

  it('pins a shell prompt and explicit cell writes, while a cursor-only restore leaves prose anchored', async () => {
    const term = terminal(36)
    const grid = trackGrid(term)
    try {
      await write(term, 'سلام دنیا\r\n\x1b[1;5H')
      expect(grid.pinnedRows()).toEqual(new Set())
      expect(paintedRuns(project(term)[0]).at(-1)?.right).toBe(36)

      await write(term, '\x1b[2;1')
      await write(term, 'Hسلام دنیا\r\n\x1b]133;A\x07فارسی ❯ ')
      expect(grid.pinnedRows()).toEqual(new Set([1, 2]))
      expect(paintedRuns(project(term, 1, false)[0])[0]?.left).toBe(0)
      expect(term.buffer.active.getLine(1)?.getCell(0)?.getChars()).toBe('س')
    } finally {
      grid.dispose()
    }
  })
})

function visual(row: BidiRow | undefined, cols: number): string {
  const columns = Array.from({ length: cols }, () => ' ')
  for (const run of row?.runs ?? []) {
    const cells = [...new Set(run.fragments.map((fragment) => fragment.cell))]
    let column = run.column
    for (const cell of run.level & 1 ? cells.toReversed() : cells) {
      columns[column] = cell.text
      column += cell.width
    }
  }
  return columns.join('').trimEnd()
}

async function screen(lines: string[], cols: number): Promise<string[]> {
  const term = terminal(cols, lines.length + 1)
  await write(term, lines.map((line) => `${line}\r\n`).join(''))
  return lines.map((line, row) =>
    project(term, row).length ? visual(project(term, row)[0], cols) : line
  )
}

describe('terminal BiDi tables', () => {
  it('keeps borders on the grid and resolves every cell on its own', async () => {
    const rows = await screen(
      [
        ' ┌──────┬──────────────────┬───────────────┐',
        ' │ ردیف │ مدل              │ پیشنهاد هدف   │',
        ' ├──────┼──────────────────┼───────────────┤',
        ' │    ۷ │ EliteBook 830 G6 │   ۱۹۱٫۷۸ یورو │',
        ' └──────┴──────────────────┴───────────────┘'
      ],
      48
    )
    expect(rows).toEqual([
      ' ┌──────┬──────────────────┬───────────────┐',
      ' │ فیدر │              لدم │   فده داهنشیپ │',
      ' ├──────┼──────────────────┼───────────────┤',
      ' │    ۷ │ EliteBook 830 G6 │   وروی ۱۹۱٫۷۸ │',
      ' └──────┴──────────────────┴───────────────┘'
    ])
  })

  it('keeps a titled box border on the grid but anchors a bare RTL divider', async () => {
    const term = terminal(40)
    await write(term, '┌─────── وضعیت ───────┐\r\n── پنل وضعیت ──\r\n')
    expect(paintedRuns(project(term, 0)[0])).toEqual([
      { text: '┌─────── ', left: 0, right: 9 },
      { text: 'وضعیت', left: 9, right: 14 },
      { text: ' ───────┐', left: 14, right: 23 }
    ])
    expect(paintedRuns(project(term, 1)[0])).toEqual([
      { text: '── پنل وضعیت ──', left: 25, right: 40 }
    ])
  })

  it('treats a multi-line cell as one paragraph and gives zero-width marks no column', async () => {
    const rows = await screen(
      [
        ' ┌─────┬──────────────────┬──────────────────────┐',
        ' │ پله │ HP EliteBook 830 │ فروش‌های تکیِ ردهٔ این  │',
        ' │     │ G8 · i5 نسل ۱۱   │ CPU نیاز داریم.      │',
        ' └─────┴──────────────────┴──────────────────────┘'
      ],
      52
    )
    expect(rows).toEqual([
      ' ┌─────┬──────────────────┬──────────────────────┐',
      ' │ هلپ │ HP EliteBook 830 │  نیا هٔدر یِکت یاهش‌ورف │',
      ' │     │ G8 · i5 ۱۱ لسن   │      .میراد زاین CPU │',
      ' └─────┴──────────────────┴──────────────────────┘'
    ])
  })

  it('reads Persian prose in a single-cell box right-to-left when it starts with a Latin name', async () => {
    const rows = await screen(
      ['│ ERP تأیید کرد که این ثبت باید │', '│ Live متوقف شود.                │'],
      34
    )
    expect(rows).toEqual([
      '│ دیاب تبث نیا هک درک دییأت ERP │',
      '│                .دوش فقوتم Live │'
    ])
  })
})

describe('terminal BiDi paragraphs wrapped by the application', () => {
  it('anchors independent Persian prose after a short English status at 80 columns', async () => {
    const term = terminal(80)
    await write(term, 'Build completed successfully\r\nآماده است\r\n')
    expect(project(term, 0)).toEqual([])
    expect(paintedRuns(project(term, 1)[0])).toEqual([{ text: 'آماده است', left: 71, right: 80 }])
  })

  it('gives a row starting with a Latin run the direction of its paragraph', async () => {
    const term = terminal(40)
    await write(
      term,
      'Plain English.\r\n\r\n' +
        'با \x1b[1mصورتی در پورت ۱\x1b[0m برد را روشن کنید و\r\n' +
        '\x1b[1mSpace نزنید\x1b[0m؛ PIN را وارد کنید.\r\n'
    )
    expect(project(term, 0)).toEqual([])
    expect(paintedRuns(project(term, 2)[0]).at(-1)).toMatchObject({
      text: 'با صورتی در پورت ',
      right: 40
    })
    expect(paintedRuns(project(term, 3)[0])).toEqual([
      { text: ' را وارد کنید.', left: 10, right: 24 },
      { text: 'PIN', left: 24, right: 27 },
      { text: ' نزنید؛ ', left: 27, right: 35 },
      { text: 'Space', left: 35, right: 40 }
    ])
  })

  it('leaves a new list item and an unrelated short row with their own direction', async () => {
    const term = terminal(40)
    await write(term, '- مورد اول\r\n- item دوم\r\nسلام\r\npackage.json فایل\r\n')
    expect(paintedRuns(project(term, 1)[0])[0]).toMatchObject({ text: '- item ', left: 0 })
    expect(paintedRuns(project(term, 3)[0])[0]).toMatchObject({ text: 'package.json ', left: 0 })
  })
})

describe('terminal BiDi base direction of mixed prose', () => {
  it('reads a Persian sentence right-to-left when it starts with a Latin name', async () => {
    const term = terminal(104)
    await write(
      term,
      'ERP تأیید شما را در \x1b[32me2873\x1b[0m ثبت کرد. آزمون فقط روی کپی ایزوله انجام می‌شود.\r\n'
    )
    expect(paintedRuns(project(term)[0])).toEqual([
      { text: ' ثبت کرد. آزمون فقط روی کپی ایزوله انجام می‌شود.', left: 32, right: 79 },
      { text: 'e2873', left: 79, right: 84 },
      { text: ' تأیید شما را در ', left: 84, right: 101 },
      { text: 'ERP', left: 101, right: 104 }
    ])
  })

  it('keeps an English rendering after " / " whole and leaves its Latin-only rows as written', async () => {
    const term = terminal(104, 12)
    await write(
      term,
      'در بازهٔ پایش نتیجهٔ تازه‌ای نرسید. از آخرین رویداد ثبت‌شده، \x1b[32me2874\x1b[0m، پیگیری را ادامه می‌دهم. / The watch ended\r\n' +
        'without a new result. I’ll resume monitoring after \x1b[32me2874\x1b[0m.\r\n\r\n' +
        'ERP هنوز نتیجهٔ آزمون نمایندگی را گزارش نکرده است. پایش ادامه دارد. / ERP has yet to report the Dealer\r\n' +
        'trial outcome. Monitoring continues.\r\n\r\n' +
        'پایش ادامه دارد. / Monitoring continues.\r\n'
    )
    expect(paintedRuns(project(term, 0)[0])).toEqual([
      { text: 'The watch ended', left: 0, right: 15 },
      { text: '، پیگیری را ادامه می‌دهم. / ', left: 15, right: 42 },
      { text: 'e2874', left: 42, right: 47 },
      {
        text: 'در بازهٔ پایش نتیجهٔ تازه‌ای نرسید. از آخرین رویداد ثبت‌شده، ',
        left: 47,
        right: 104
      }
    ])
    expect(project(term, 1)).toEqual([])
    expect(paintedRuns(project(term, 3)[0])).toEqual([
      { text: 'ERP has yet to report the Dealer', left: 3, right: 35 },
      {
        text: ' هنوز نتیجهٔ آزمون نمایندگی را گزارش نکرده است. پایش ادامه دارد. / ',
        left: 35,
        right: 101
      },
      { text: 'ERP', left: 101, right: 104 }
    ])
    expect(project(term, 4)).toEqual([])
    expect(paintedRuns(project(term, 6)[0])).toEqual([
      { text: 'Monitoring continues.', left: 64, right: 85 },
      { text: 'پایش ادامه دارد. / ', left: 85, right: 104 }
    ])
  })

  it('leaves mostly Latin rows and bare numbers left-to-right', async () => {
    const term = terminal(40, 8)
    await write(term, 'git commit -m "پیام تازه"\r\n\r\n+۱۲۳\r\n\r\n۱۲٪\r\n\r\nتاریخچهٔ CRM\r\n')
    expect(paintedRuns(project(term, 0)[0])[0]).toEqual({
      text: 'git commit -m "',
      left: 0,
      right: 15
    })
    expect(paintedRuns(project(term, 2)[0])).toEqual([{ text: '+۱۲۳', left: 0, right: 4 }])
    expect(paintedRuns(project(term, 4)[0])).toEqual([{ text: '۱۲٪', left: 0, right: 3 }])
    expect(paintedRuns(project(term, 6)[0])).toEqual([
      { text: 'CRM', left: 29, right: 32 },
      { text: 'تاریخچهٔ ', left: 32, right: 40 }
    ])
  })
})

const PANEL = '\x1b[48;5;235m'

/** A split-screen TUI: a left pane, then a right pane on its own background; rows are spaced out. */
async function splitScreen(
  rows: [left: string, right: string][],
  leftWidth: number,
  rightWidth: number,
  divider = PANEL,
  align = true
): Promise<string[]> {
  const bar = divider === PANEL ? '' : divider
  const cols = leftWidth + rightWidth + bar.length
  const term = terminal(cols, rows.length * 2 + 1)
  const blank = `${' '.repeat(leftWidth)}${divider}${' '.repeat(rightWidth)}\x1b[0m\r\n`
  await write(
    term,
    rows
      .map(
        ([left, right]) =>
          `${left.padEnd(leftWidth)}${divider}${right.padEnd(rightWidth)}\x1b[0m\r\n${blank}`
      )
      .join('')
  )
  return rows.map(([left, right], index) => {
    const [layout] = project(term, index * 2, align)
    return layout ? visual(layout, cols) : `${left.padEnd(leftWidth)}${bar}${right}`
  })
}

describe('terminal BiDi panes', () => {
  it('keeps a Persian table on its own grid beside a status pane', async () => {
    const rows = await splitScreen(
      [
        ['│ نام │ 123 │', 'README.md'],
        ['│ کار │ 456 │', 'git status']
      ],
      16,
      10
    )
    expect(rows).toEqual(['│ مان │ 123 │   README.md', '│ راک │ 456 │   git status'])
  })

  it('keeps every cell inside the pane it was written in', async () => {
    const rows = await splitScreen(
      [
        ['سلام دنیا', 'README.md +1'],
        ['plain text', 'متن فارسی'],
        ['سلام دنیا', 'متن فارسی'],
        ['ERP تایید شد و ثبت شد', '+17 -15'],
        ['git commit -m "پیام"', ''],
        ['سلام. / Hello world.', 'src/main.ts']
      ],
      24,
      16
    )
    expect(rows).toEqual([
      '               ایند مالسREADME.md +1',
      'plain text                     یسراف نتم',
      '               ایند مالس       یسراف نتم',
      '   دش تبث و دش دییات ERP+17 -15',
      'git commit -m "مایپ"',
      '    Hello world. / .مالسsrc/main.ts'
    ])
  })

  it('reorders in place inside each pane when the application addresses the grid', async () => {
    const rows = await splitScreen(
      [
        ['● سلام دنیا', 'README.md +1'],
        ['plain text', 'فارسی file.ts']
      ],
      16,
      16,
      PANEL,
      false
    )
    expect(rows).toEqual(['ایند مالس ●     README.md +1', 'plain text      file.ts یسراف'])
  })

  it('splits at a vertical bar that stays in one column, not at a bar in prose', async () => {
    const rows = await splitScreen(
      [
        ['سلام دنیا', 'README.md +1'],
        ['plain text', 'متن فارسی']
      ],
      12,
      14,
      '│'
    )
    expect(rows).toEqual(['   ایند مالس│README.md +1', 'plain text  │     یسراف نتم'])

    const term = terminal(20, 4)
    await write(term, 'above\r\nسلام │ دنیا\r\nbelow\r\n')
    expect(visual(project(term, 1)[0], 20)).toBe('         ایند │ مالس')
  })

  it('keeps a changing scrollbar in the last column beside RTL text', async () => {
    const term = terminal(20)
    const bars = ['┊', '▀', '█', '▒', '│', '|']
    await write(
      term,
      bars
        .map((bar, row) => (row === 2 ? '✓ Privacy / حریم من' : 'مقادیر کنار فیلدها.') + bar)
        .join('\r\n')
    )
    for (const align of [true, false]) {
      for (const [row, text] of bars.entries()) {
        expect(paintedRuns(project(term, row, align)[0])).toContainEqual({
          text,
          left: 19,
          right: 20
        })
      }
    }
  })

  it('keeps repeated horizontal block graphics inside RTL prose', async () => {
    const term = terminal(16)
    await write(term, 'سلام  ██▓░▏\r\n'.repeat(3))
    expect(visual(project(term, 1)[0], 16)).toBe('     ▏░▓██  مالس')
  })

  it('keeps three same-background rows contained across a divider gap and redraw after resize', async () => {
    const term = terminal(34, 5)
    await write(term, '\x1b[?1049h')
    const draw = (leftWidth: number, cols: number): Promise<void> => {
      const rows = ['│', ' ', '│'].map(
        (bar) =>
          `سلام دنیا${' '.repeat(leftWidth - 9)}${bar}README.md${' '.repeat(cols - leftWidth - 10)}`
      )
      return write(term, `\x1b[2J\x1b[H${rows.join('\r\n')}`)
    }
    const check = (leftWidth: number): void => {
      for (let y = 0; y < 3; y++) {
        const runs = paintedRuns(project(term, y)[0])
        expect(runs.find(({ text }) => text.includes('سلام'))?.right).toBe(leftWidth)
        expect(runs.find(({ text }) => text.includes('README.md'))?.left).toBe(leftWidth + 1)
      }
    }
    await draw(13, 34)
    check(13)
    term.resize(27, 5)
    await draw(11, 27)
    check(11)
  })

  it('leaves an indented block on its own background as a single grid row', async () => {
    const term = terminal(20, 5)
    await write(term, `  ${PANEL}سلام دنیا\x1b[0m\r\n`.repeat(4))
    expect(visual(project(term, 1)[0], 20)).toBe('  ایند مالس')
  })
})
