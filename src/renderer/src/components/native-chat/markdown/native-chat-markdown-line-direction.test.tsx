// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { detectChatProseDirection } from '@/components/comment-markdown/markdown-text-direction'
import { NativeChatMarkdown } from './NativeChatMarkdown'

afterEach(cleanup)

const EN =
  'Removing the four approved Wine prefixes reclaimed 4.93 GiB. Their logs and work directories remain. The replacement scan is now writing directly to disk, with 9.39 GiB free at startup.'
const FA =
  'حذف چهار محیط تأییدشدهٔ Wine حدود ۴٫۹۳ GiB آزاد کرد. لاگ‌ها و پوشه‌های کاری باقی ماندند. اسکن جایگزین مستقیماً روی دیسک شروع شده و در زمان شروع ۹٫۳۹ GiB آزاد بود.'
const FA_LATIN_LEAD = 'Orca نسخهٔ جدید را روی دیسک نصب کرد.'

type Props = Partial<React.ComponentProps<typeof NativeChatMarkdown>>

const markdown = (content: string, props: Props = {}): HTMLElement =>
  render(<NativeChatMarkdown content={content} variant="document" {...props} />).container

/** The paragraph's direction, then each later line as `dir display: text` ("-" when inherited). */
const lines = (p: Element | null): string[] => [
  p?.getAttribute('dir') ?? '-',
  ...[...(p?.children ?? [])]
    .filter((child) => child.tagName === 'SPAN' && !child.hasAttribute('data-word-group'))
    .map(
      (line) =>
        `${line.getAttribute('dir') ?? '-'} ${line.className || 'inline'}: ${line.textContent?.trim()}`
    )
]
const paragraph = (content: string, props?: Props): string[] =>
  lines(markdown(content, props).querySelector('p'))

describe('chat paragraph line direction', () => {
  it('turns the Persian lines of an English paragraph right-to-left, for soft and hard breaks, streamed or not', () => {
    for (const lineBreak of ['\n', '  \n', '\\\n']) {
      for (const props of [
        {},
        { streaming: true },
        { growing: true, fadeFrom: 0 }
      ] satisfies Props[]) {
        const container = markdown(`${EN}${lineBreak}${FA}${lineBreak}${FA_LATIN_LEAD}`, props)
        const p = container.querySelector('p')
        expect(lines(p)).toEqual(['ltr', `rtl block: ${FA}`, `rtl block: ${FA_LATIN_LEAD}`])
        expect(p?.textContent).toBe(`${EN}\n${FA}\n${FA_LATIN_LEAD}`)
        // A break ends its line's span, so no block line is followed by an empty row.
        expect(
          [...container.querySelectorAll('br')].map((br) => br.nextElementSibling?.tagName)
        ).toEqual(['SPAN', undefined])
      }
    }
  })

  it('preserves inline formatting across a directional line break', () => {
    const p = markdown(`**${EN}\\\n${FA_LATIN_LEAD}**`).querySelector('p')
    expect(p?.getAttribute('dir')).toBe('ltr')
    expect(p?.querySelector(':scope > strong')?.textContent).toBe(EN)
    expect(p?.querySelector(':scope > span[dir="rtl"] > strong')?.textContent?.trim()).toBe(
      FA_LATIN_LEAD
    )
    expect(p?.querySelectorAll('br')).toHaveLength(1)
  })

  it('turns an English line of a Persian paragraph left-to-right, and only a line without RTL text', () => {
    expect(paragraph(`${FA}\n${EN}`)).toEqual(['rtl', `ltr block: ${EN}`])
    expect(paragraph(`${FA}\nWine prefixes را حذف کرد\npnpm check:changed`)).toEqual([
      'rtl',
      '- inline: Wine prefixes را حذف کرد',
      'ltr block: pnpm check:changed'
    ])
    // Inline code is not prose: a line of it alone stays where the paragraph puts it.
    expect(paragraph(`${FA}\n\`pnpm test\``)).toEqual(['rtl', '- inline: pnpm test'])
    expect(paragraph(`${EN}\n\`src/app.ts\` ${FA_LATIN_LEAD}`)).toEqual([
      'ltr',
      `rtl block: src/app.ts ${FA_LATIN_LEAD}`
    ])
  })

  it('leaves single-direction paragraphs and the other blocks as they were', () => {
    expect(paragraph(EN)).toEqual(['ltr'])
    expect(paragraph(FA)).toEqual(['rtl'])
    expect(paragraph(`<p dir="auto">${FA_LATIN_LEAD}</p>`)).toEqual(['auto'])
    expect(paragraph(`${EN}\n${EN}`)).toEqual(['ltr', `- inline: ${EN}`])
    expect(paragraph(`${FA}\n${FA_LATIN_LEAD}`)).toEqual(['rtl', `- inline: ${FA_LATIN_LEAD}`])

    const container = markdown(
      [
        `## ${FA_LATIN_LEAD}`,
        `> ${EN}\n> ${FA}`,
        `- ${EN}\n- ${FA} [پیوند](https://example.com) \`code\``,
        `| Name | نام |\n| --- | --- |\n| ${EN} | ${FA} |`
      ].join('\n\n')
    )
    const dirs = (selector: string): (string | null)[] =>
      [...container.querySelectorAll(selector)].map((element) => element.getAttribute('dir'))
    expect(dirs('h2')).toEqual(['rtl'])
    expect(lines(container.querySelector('blockquote p'))).toEqual(['ltr', `rtl block: ${FA}`])
    expect(dirs('ul')).toEqual(['ltr'])
    expect(dirs('li > span')).toEqual([null, 'rtl'])
    expect(dirs('th, td')).toEqual(['ltr', 'rtl', 'ltr', 'rtl'])
    expect(dirs('code')).toEqual(['ltr'])
  })

  it('turns the opposite lines of a tight list item, and keeps a one-direction item as it was', () => {
    for (const props of [{}, { growing: true, fadeFrom: 0 }] satisfies Props[]) {
      const items = [
        ...markdown(
          [`- ${EN}\n  ${FA}\n  ${FA_LATIN_LEAD}`, `- ${FA}\n  ${EN}`, `- ${FA}`, `- ${EN}`].join(
            '\n'
          ),
          props
        ).querySelectorAll('li')
      ]
      const runs = (li: Element): string[] =>
        [...li.children]
          .filter((child) => child.tagName === 'SPAN' && !child.hasAttribute('data-word-group'))
          .map(
            (run) =>
              `${run.getAttribute('dir') ?? '-'} ${run.className || 'inline'}: ${run.textContent?.trim()}`
          )
      expect(items.map(runs)).toEqual([
        [
          `- inline: ${EN}`,
          `rtl block text-start: ${FA}`,
          `rtl block text-start: ${FA_LATIN_LEAD}`
        ],
        [`rtl inline: ${FA}`, `ltr block text-start: ${EN}`],
        [`rtl inline: ${FA}`],
        [`- inline: ${EN}`]
      ])
      expect(items.map((li) => li.className.includes('text-end'))).toEqual([
        false,
        true,
        true,
        false
      ])
      // A break stays beside an unturned line and ends a turned one, so no empty row follows it.
      expect([...items[0].querySelectorAll('br')].map((br) => br.parentElement?.tagName)).toEqual([
        'LI',
        'SPAN'
      ])
    }
  })

  it('keeps streamed words mounted when a later line arrives and turns', () => {
    const props = { variant: 'document', growing: true, fadeFrom: 0 } as const
    const view = render(<NativeChatMarkdown content={EN} {...props} />)
    const word = view.container.querySelector('[data-word]')
    expect(word).not.toBeNull()
    view.rerender(<NativeChatMarkdown content={`${EN}\nحذف`} {...props} />)
    const persian = view.container.querySelector('p > span[dir="rtl"] [data-word]')
    expect(persian).not.toBeNull()
    view.rerender(<NativeChatMarkdown content={`${EN}\n${FA}`} {...props} />)
    expect(view.container.querySelector('[data-word]')).toBe(word)
    expect(view.container.querySelector('p > span[dir="rtl"] [data-word]')).toBe(persian)
  })

  it('reads mostly Persian prose right-to-left whatever its Latin lead-in, and quoted Persian left-to-right', () => {
    expect(detectChatProseDirection('Orca BiDi v1 app نصب شد و همه چیز درست کار می‌کند')).toBe('rtl')
    expect(detectChatProseDirection(FA_LATIN_LEAD)).toBe('rtl')
    expect(detectChatProseDirection('The installer says “آمادهٔ نصب است” before it starts.')).toBe(
      'ltr'
    )
    expect(detectChatProseDirection('git commit -m "پیام"')).toBe('ltr')
    expect(detectChatProseDirection(`${EN} ${FA}`)).toBe('ltr')
  })
})
