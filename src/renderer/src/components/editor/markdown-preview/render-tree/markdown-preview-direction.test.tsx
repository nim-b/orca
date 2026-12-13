// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MarkdownPreviewAnnotationContext } from '../review/markdown-preview-annotation-context'
import type { MarkdownPreviewAnnotationRenderers } from '../review/use-markdown-preview-annotation-renderers'
import { MarkdownPreviewBody } from './MarkdownPreviewBody'
import { annotatedBlockComponents } from './use-markdown-preview-components'

afterEach(cleanup)

const EN =
  'The signatures and boot logs matched the measurements in all four reports. [Physical test results](results.md)'
const FA =
  '**به زبان ساده:** ساعتِ تراشهٔ امنیتی مثل کرنومتری است. `clock.safe=false` یعنی تراشه نمی‌تواند تضمین کند که عدد تکرار نشده است. آزمون ۷۵ دقیقه‌ای به [نسخهٔ آینده](next.md) موکول شد.'

const annotations: MarkdownPreviewAnnotationRenderers = {
  activeAnnotationBlockKey: null,
  renderAnnotationControls: () => null,
  wrapAnnotatedBlock: (_tag, _node, rendered) => rendered,
  getMarkdownCommentsForRange: () => [],
  handleAnnotatedMarkdownBlockClick: () => {}
}

const preview = (content: string): HTMLElement =>
  render(
    <MarkdownPreviewAnnotationContext.Provider value={annotations}>
      <MarkdownPreviewBody content={content} components={annotatedBlockComponents} />
    </MarkdownPreviewAnnotationContext.Provider>
  ).container

/** Each matching element as `dir: text` ("-" when it inherits). */
const dirs = (container: HTMLElement, selector: string): string[] =>
  [...container.querySelectorAll(selector)].map(
    (element) => `${element.getAttribute('dir') ?? '-'}: ${element.textContent?.trim()}`
  )
const dirOf = (content: string, selector = 'p'): string | null | undefined =>
  preview(content).querySelector(selector)?.getAttribute('dir')

describe('markdown preview direction', () => {
  it('reads a Persian paragraph right-to-left whatever it opens with, and English left-to-right', () => {
    expect(dirOf(FA)).toBe('rtl')
    expect(dirOf('`clock.safe=false` یعنی تراشه نمی‌تواند تضمین کند.')).toBe('rtl')
    expect(dirOf('[نتایج](results.md) آزمون فیزیکی آماده است.')).toBe('rtl')
    expect(dirOf('TPM ساعتِ تراشهٔ امنیتی را هر چند وقت یک بار ذخیره می‌کند.')).toBe('rtl')
    expect(dirOf(EN)).toBe('ltr')
    expect(dirOf('Run `pnpm test` in /usr/local/bin and read the فارسی note.')).toBe('ltr')
    expect(dirOf('# گزارش آزمون MI512', 'h1')).toBe('rtl')
    expect(dirOf('## Clock flag', 'h2')).toBe('ltr')
  })

  it('gives each line of a mixed paragraph its own direction, for soft and hard breaks', () => {
    for (const lineBreak of ['\n', '  \n', '\\\n']) {
      const container = preview(`${EN}${lineBreak}${FA}`)
      expect(container.querySelector('p')?.getAttribute('dir')).toBe('ltr')
      expect(dirs(container, 'p > span[dir]')).toHaveLength(1)
      const line = container.querySelector('p > span[dir]')
      expect(line?.getAttribute('dir')).toBe('rtl')
      expect(line?.className).toBe('block')
      expect(line?.textContent?.trim().startsWith('به زبان ساده:')).toBe(true)
    }
    const container = preview(`${FA}\npnpm check:changed`)
    expect(container.querySelector('p')?.getAttribute('dir')).toBe('rtl')
    expect(dirs(container, 'p > span[dir]')).toEqual(['ltr: pnpm check:changed'])
    // Separate paragraphs each take their own.
    expect(dirs(preview(`${EN}\n\n${FA}`), 'p').map((entry) => entry.slice(0, 3))).toEqual([
      'ltr',
      'rtl'
    ])
  })

  it('puts list markers on the list’s side and turns the items that read the other way', () => {
    const container = preview('- مورد اول با `inline code`\n- مورد دوم\n- English item')
    expect(container.querySelector('ul')?.getAttribute('dir')).toBe('rtl')
    expect(
      [...container.querySelectorAll('li')].map((li) => [
        li.getAttribute('dir'),
        li.className,
        li.querySelector('span')?.getAttribute('dir') ?? null
      ])
    ).toEqual([
      [null, 'text-start', null],
      [null, 'text-start', null],
      [null, 'text-end', 'ltr']
    ])
    expect(dirOf('1. First step\n2. Second step', 'ol')).toBe('ltr')
    const tasks = preview('- [ ] کار انجام‌نشده\n- [x] کار انجام‌شده')
    expect(tasks.querySelector('ul')?.getAttribute('dir')).toBe('rtl')
    expect(tasks.querySelector('ul')?.className).toContain('contains-task-list')
    expect(tasks.querySelectorAll('li.task-list-item > input[type="checkbox"]')).toHaveLength(2)
  })

  it('directs block quotes and table cells by their own text and leaves code alone', () => {
    expect(dirOf('> نقل‌قول فارسی که باید از راست شروع شود.', 'blockquote')).toBe('rtl')
    expect(dirOf('> English quote.', 'blockquote')).toBe('ltr')
    const table = preview('| Name | توضیح |\n| --- | --- |\n| clock.safe | ساعت تراشه امن نیست. |')
    expect(table.querySelector('table')?.hasAttribute('dir')).toBe(false)
    expect(dirs(table, 'th, td')).toEqual([
      'ltr: Name',
      'rtl: توضیح',
      'ltr: clock.safe',
      'rtl: ساعت تراشه امن نیست.'
    ])
    const code = preview('```sh\necho "سلام"\n```\n\n`سلام`')
    expect(code.querySelector('pre')?.hasAttribute('dir')).toBe(false)
    expect(dirs(code, 'p')).toEqual(['-: سلام'])
  })
})
