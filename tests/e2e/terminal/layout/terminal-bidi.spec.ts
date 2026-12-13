import { waitForActivePanePtyId } from '../input/terminal'
import { waitForPtyShellEcho } from '../lifecycle/terminal-pty-readiness'
import { expect } from '@stablyai/playwright-test'
import { test } from '../../desktop/electron-fixtures/orca-app'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady,
  waitForStartupWorktreeRefresh
} from '../../desktop/renderer-probes/store'

test.use({ orcaAppExtraEnv: { ORCA_BACKGROUND_LAUNCH: '1' } })

test('dragging projected Persian glyphs selects logical text in a split transcript', async ({
  orcaPage: page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await waitForSessionReady(page)
  await waitForStartupWorktreeRefresh(page)
  await waitForActiveWorktree(page)
  await ensureTerminalVisible(page)
  await waitForPtyShellEcho(page, await waitForActivePanePtyId(page), 15_000)
  const tabId = await page.evaluate(async () => {
    const id = window.__store!.getState().activeTabId!
    const term = window.__paneManagers!.get(id)!.getActivePane()!.terminal
    const text = 'سلام دنیا'
    // Loading a fallback face replaces the projected rows and invalidates their selection bounds.
    await document.fonts.load(`${term.options.fontSize}px ${term.options.fontFamily}`, text)
    await document.fonts.ready
    const rows = ['│', ' ', '│'].map((bar) => `${text.padEnd(24)}${bar}README.md`)
    // The status pane loses its middle divider during a Claude Code redraw.
    const replay = `\x1b[?1049h\x1b[2J\x1b[H${rows.join('\r\n')}\r\nClaude Code`
    await new Promise<void>((done) => term.write(replay, done))
    return id
  })
  const rows = page
    .locator('.orca-experimental-bidi [data-bidi-row]:visible')
    .filter({ hasText: 'README.md' })
  await expect(rows).toHaveCount(3)
  const points = await rows.evaluateAll((elements) =>
    elements.map((row) => {
      const rtl = row.querySelector<HTMLElement>('span[style*="direction: rtl"]')!
      const file = Array.from(row.querySelectorAll('span')).find(
        (span) => span.style.direction === 'ltr' && span.textContent?.includes('README.md')
      )!
      const range = document.createRange()
      range.setStartBefore(rtl.children[0])
      range.setEndAfter(rtl.children[3])
      const rect = range.getBoundingClientRect()
      return {
        from: rect.right - 1,
        to: rect.left + 1,
        y: rect.top + rect.height / 2,
        file: file.getBoundingClientRect().left
      }
    })
  )
  expect(points).toHaveLength(3)
  for (const point of points) {
    expect(point.from).toBeGreaterThan(point.to)
    expect(point.from).toBeLessThan(point.file)
  }
  const { from, to, y } = points[1]
  await page.mouse.move(from, y)
  await page.mouse.down()
  await page.mouse.move(to, y, { steps: 8 })
  await page.mouse.up()
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.__paneManagers!.get(id)!.getActivePane()!.terminal.getSelection(),
        tabId
      )
    )
    .toBe('سلام')
})
