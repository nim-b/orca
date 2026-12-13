import { expect, type Locator } from '@stablyai/playwright-test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { buildShellCommandFromArgv } from '../../../../src/shared/agent-launch/startup/tui-agent-startup-shell'
import { test } from '../../desktop/electron-fixtures/orca-app'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady,
  waitForStartupWorktreeRefresh
} from '../../desktop/renderer-probes/store'
import { openNewTabMenu } from '../../terminal/layout/terminal-tab-menu'

async function expectParagraph(
  paragraph: Locator,
  text: string,
  direction: 'ltr' | 'rtl'
): Promise<void> {
  await expect(paragraph).toHaveText(text)
  await expect(paragraph).toHaveCSS('direction', direction)
}

test.use({ orcaAppExtraEnv: { ORCA_BACKGROUND_LAUNCH: '1' } })

test('preserves mixed-direction chat text through editing, send, and streaming', async ({
  electronApp,
  orcaPage: page
}, testInfo) => {
  const launchLog = testInfo.outputPath('claude.jsonl')
  const releasePath = testInfo.outputPath('finish-claude-reply')
  await mkdir(testInfo.outputDir, { recursive: true })
  const stub = path.join(process.cwd(), 'tests', 'e2e', 'fixtures', 'structured-claude-stub.cjs')
  const command = buildShellCommandFromArgv(
    [process.execPath, stub, launchLog],
    process.platform === 'win32' ? 'cmd' : 'posix'
  )
  const replyRtl = 'النتيجة من Orca (42).'
  const replyLtr = 'English reply with שלום (17)'
  const replyTail = ' is complete.'

  // Host readiness includes a managed release lookup even for the explicit CLI override.
  await electronApp.evaluate(({ net, session }) => {
    const releases = 'https://downloads.claude.ai/claude-code-releases'
    const version = '2.1.280'
    session.defaultSession.protocol.handle('https', (request) => {
      if (request.url === `${releases}/latest` || request.url === `${releases}/stable`) {
        return new Response(version)
      }
      if (request.url === `${releases}/${version}/manifest.json`) {
        return Response.json({ version, platforms: {} })
      }
      return net.fetch(request, { bypassCustomProtocolHandlers: true })
    })
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await waitForSessionReady(page)
  await waitForStartupWorktreeRefresh(page)
  await waitForActiveWorktree(page)
  await ensureTerminalVisible(page)
  await page.evaluate(
    async ({ command, partial, tail, releasePath }) => {
      await window.__store!.getState().updateSettings({
        nativeChatProviders: { claude: true },
        agentCmdOverrides: { claude: command },
        agentDefaultEnv: {
          claude: { ORCA_E2E_CLAUDE_STREAMED_REPLY: JSON.stringify({ partial, tail, releasePath }) }
        }
      })
    },
    { command, partial: `${replyRtl}\n\n${replyLtr}`, tail: replyTail, releasePath }
  )
  const activeTab = page.locator('[data-testid="sortable-tab"][data-active="true"]')
  await expect(activeTab).toHaveAttribute('data-tab-id', /.+/)
  const terminalTabId = await activeTab.getAttribute('data-tab-id')

  await openNewTabMenu(page)
  const claudeMenuItem = page.getByRole('menuitem', { name: /^Claude(?:\s|$)/ }).first()
  await expect(claudeMenuItem).toBeEnabled()
  await claudeMenuItem.click()

  const chat = page.locator('[data-native-chat-root="true"]:visible')
  const composer = chat.getByRole('textbox').and(page.locator('[data-native-chat-prompt-editor]'))
  const editorParagraphs = composer.locator(':scope > p')
  const transcriptParagraphs = chat.locator('[data-native-chat-scroll] .native-chat-markdown p')
  const promptRtl = 'שלום Orca (42) עולם'
  const promptLtr = 'English with مرحبا and می\u200cروم (17).'

  await expect(composer).toBeEditable()
  await composer.focus()
  await page.keyboard.insertText('שלום Orca (42) עולמ')
  await expectParagraph(editorParagraphs.first(), 'שלום Orca (42) עולמ', 'rtl')
  await composer.press('Shift+ArrowRight')
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('מ')
  await page.keyboard.insertText('ם')
  await composer.press('Shift+Enter')
  await composer.press('Shift+Enter')
  await page.keyboard.insertText(promptLtr)
  await expect(editorParagraphs).toHaveCount(3)
  await expectParagraph(editorParagraphs.nth(0), promptRtl, 'rtl')
  await expectParagraph(editorParagraphs.nth(2), promptLtr, 'ltr')
  await expect(chat.getByRole('button', { name: 'Send', exact: true })).toBeEnabled()
  await composer.press('Enter')

  await expect(chat).toHaveAttribute('data-native-chat-working', 'true')
  await expect(transcriptParagraphs).toHaveCount(4)
  await expectParagraph(transcriptParagraphs.nth(0), promptRtl, 'rtl')
  await expectParagraph(transcriptParagraphs.nth(1), promptLtr, 'ltr')
  await expectParagraph(transcriptParagraphs.nth(2), replyRtl, 'rtl')
  await expectParagraph(transcriptParagraphs.nth(3), replyLtr, 'ltr')
  const loggedInput = await readFile(testInfo.outputPath('claude-inputs.jsonl'), 'utf8')
  const sentMessages = loggedInput
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line))
  expect(sentMessages).toContainEqual({
    role: 'user',
    content: [{ type: 'text', text: `${promptRtl}\n\n${promptLtr}` }]
  })

  const chatTabId = await activeTab.getAttribute('data-tab-id')
  const draftRtl = 'پیگیری می\u200cکنم با Orca (23).'
  const draftLtr = 'Follow up with שלום (31).'
  await expect(composer).toHaveText('')
  await composer.focus()
  await page.keyboard.insertText(draftRtl)
  await composer.press('Shift+Enter')
  await page.keyboard.insertText(draftLtr)

  await page.locator(`[data-tab-id="${terminalTabId}"]`).click({ force: true })
  await expect(composer).toBeHidden()
  await page.locator(`[data-tab-id="${chatTabId}"]`).click({ force: true })
  await expectParagraph(editorParagraphs.nth(0), draftRtl, 'rtl')
  await expectParagraph(editorParagraphs.nth(1), draftLtr, 'ltr')

  await writeFile(releasePath, '')
  await expect(chat).toHaveAttribute('data-native-chat-working', 'false')
  await expect(transcriptParagraphs).toHaveCount(4)
  await expectParagraph(transcriptParagraphs.nth(2), replyRtl, 'rtl')
  await expectParagraph(transcriptParagraphs.nth(3), `${replyLtr}${replyTail}`, 'ltr')
  await expectParagraph(editorParagraphs.nth(0), draftRtl, 'rtl')
  await expectParagraph(editorParagraphs.nth(1), draftLtr, 'ltr')
})
