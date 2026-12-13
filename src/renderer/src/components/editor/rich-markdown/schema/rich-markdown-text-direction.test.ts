// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { createRichMarkdownEditorCodec } from '../document/rich-markdown-source-transport'
import { encodeRawMarkdownHtmlForRichEditor } from '../raw-source/raw-markdown-html'
import { createRichMarkdownExtensions } from './rich-markdown-extensions'
import { RICH_MARKDOWN_OWN_LINE_DIRECTION_CLASS } from './rich-markdown-text-direction'

const EN =
  'The signatures and boot logs matched the measurements in all four reports. [Physical test results](results.md)'
const FA =
  '**به زبان ساده:** ساعتِ تراشهٔ امنیتی مثل کرنومتری است. `clock.safe=false` یعنی تراشه نمی‌تواند تضمین کند که عدد تکرار نشده است. آزمون ۷۵ دقیقه‌ای به [نسخهٔ آینده](next.md) موکول شد.'

function withEditor<T>(source: string, run: (editor: Editor) => T): T {
  const codec = createRichMarkdownEditorCodec()
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: createRichMarkdownExtensions({ codec }),
    content: encodeRawMarkdownHtmlForRichEditor(source, codec),
    contentType: 'markdown'
  })
  try {
    return run(editor)
  } finally {
    editor.destroy()
  }
}

/** Each matching element as `dir`, plus `lines` when its lines take their own ("-" when inherited). */
const dirs = (source: string, selector: string): string[] =>
  withEditor(source, (editor) =>
    [...editor.view.dom.querySelectorAll(selector)].map(
      (element) =>
        (element.getAttribute('dir') ?? '-') +
        (element.classList.contains(RICH_MARKDOWN_OWN_LINE_DIRECTION_CLASS) ? ' lines' : '')
    )
  )

describe('rich markdown text direction', () => {
  it('reads a Persian paragraph right-to-left whatever it opens with, and English left-to-right', () => {
    expect(dirs(`${EN}\n\n${FA}`, 'p')).toEqual(['ltr', 'rtl'])
    expect(dirs('`clock.safe=false` یعنی تراشه نمی‌تواند تضمین کند.', 'p')).toEqual(['rtl'])
    expect(dirs('TPM ساعتِ تراشهٔ امنیتی را هر چند وقت یک بار ذخیره می‌کند.', 'p')).toEqual(['rtl'])
    expect(dirs('Run `pnpm test` in /usr/local/bin and read the فارسی note.', 'p')).toEqual(['ltr'])
    expect(dirs('# گزارش آزمون MI512\n\n## Clock flag', 'h1, h2')).toEqual(['rtl', 'ltr'])
  })

  it('uses the first prose after a neutral break and excludes quoted code', () => {
    expect(dirs('...  \nگزارش امروز', 'p')).toEqual(['rtl'])
    expect(dirs('> ```sh\n> echo سلام\n> ```\n>\n> Results', 'blockquote')).toEqual(['ltr'])
  })

  it('keeps a soft newline in a single editable paragraph', () => {
    const source = 'Build passed.\nگزارش آماده است.'
    withEditor(source, (editor) => {
      expect(editor.view.dom.querySelectorAll('p')).toHaveLength(1)
      expect(editor.view.dom.querySelector('.ProseMirror-widget')).toBeNull()
      expect(editor.getMarkdown().trim()).toBe(source)
    })
  })

  it('directs hard-broken lines with a Latin lead or no strong characters through edits', () => {
    const fa = 'TPM ساعتِ تراشهٔ امنیتی را هر چند وقت یک بار ذخیره می‌کند.'
    const source = `${EN}  \n...  \n${fa}`
    withEditor(source, (editor) => {
      const p = editor.view.dom.querySelector('p')
      expect(p?.getAttribute('dir')).toBe('ltr')
      expect(p?.classList.contains(RICH_MARKDOWN_OWN_LINE_DIRECTION_CLASS)).toBe(true)
      expect(
        [...p!.querySelectorAll('.ProseMirror-widget')].map((mark) => mark.textContent)
      ).toEqual(['\u200e', '\u200e', '\u200f'])
      expect(editor.getMarkdown().trim()).toBe(source)
      editor.commands.setContent('English first<br>Second English line.')
      expect(editor.view.dom.querySelector('.ProseMirror-widget')).toBeNull()
    })
    expect(dirs(`${FA}\\\npnpm check:changed`, 'p')).toEqual(['rtl lines'])
  })

  it('directs lists, quotes and the text of table cells, and leaves the table grid alone', () => {
    const source = [
      '- مورد اول با `inline code`',
      '- مورد دوم',
      '- English item',
      '',
      '1. First step',
      '',
      '> نقل‌قول فارسی که باید از راست شروع شود.',
      '',
      '| Name | توضیح |',
      '| --- | --- |',
      '| clock.safe | ساعت تراشه امن نیست. |',
      '',
      '```sh',
      'echo "سلام"',
      '```'
    ].join('\n')
    expect(dirs(source, 'ul, ol, blockquote')).toEqual(['rtl', 'ltr', 'rtl'])
    expect(dirs(source, 'li > p')).toEqual(['rtl', 'rtl', 'ltr', 'ltr'])
    expect(dirs(source, 'th > p, td > p')).toEqual(['ltr', 'rtl', 'ltr', 'rtl'])
    expect(dirs(source, 'table, th, td')).toEqual(['-', '-', '-', '-', '-'])
  })

  it('follows edits and never writes direction into the Markdown', () => {
    withEditor('', (editor) => {
      const paragraph = (): Element | null => editor.view.dom.querySelector('p')
      expect(paragraph()?.hasAttribute('dir')).toBe(false)
      editor.commands.insertContent('سلام دنیا')
      expect(paragraph()?.getAttribute('dir')).toBe('rtl')
      editor.commands.setContent('Hello world')
      expect(paragraph()?.getAttribute('dir')).toBe('ltr')
    })
    const source = `${EN}\n\n${FA}\n\n- مورد اول\n- مورد دوم`
    withEditor(source, (editor) => {
      expect(editor.getMarkdown().trim()).toBe(source)
      expect(JSON.stringify(editor.getJSON())).not.toContain('"dir"')
      editor.commands.setTextSelection(1)
      editor.commands.insertContent('Updated ')
      expect(editor.view.dom.querySelectorAll('p')[1].getAttribute('dir')).toBe('rtl')
      expect(editor.getMarkdown().trim()).toBe(`Updated ${source}`)
    })
  })
})
