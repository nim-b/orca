import { expect, it } from 'vitest'
import { markdownProseDirection } from './mobile-markdown-direction'
import { withLastBlockClosed } from './mobile-markdown-streaming'
import { parseMobileMarkdownTree, markdownTokens } from './mobile-markdown-tree'

it.each([
  ['**PIN** را در این صفحه وارد کنید', 'rtl'],
  ['ERP در این بخش فعال است', 'rtl'],
  ['[https://orca.dev](https://orca.dev) `src/app.ts` متن فارسی', 'rtl'],
  ['`git status` [src/app.ts](./src/app.ts)', 'ltr'],
  ['[متن فارسی](https://orca.dev) `git status`', 'rtl'],
  ['[`src/app.ts`](./src/app.ts) متن فارسی', 'rtl'],
  ['<kbd>Ctrl</kbd> <em>گزارش امروز</em>', 'rtl'],
  ['\u2066Build \u2067nested\u2069 logs\u2069 گزارش', 'rtl'],
  ['\u2068سلام\u2069 Release notes', 'ltr'],
  ['\u2066Build logs\u2069 42', 'ltr'],
  ['[./سلام](./سلام) Test', 'ltr'],
  ['# گزارش  \n`ls`', 'rtl'],
  ['---', 'ltr'],
  ['<sup>گزارش</sup> 42', 'rtl'],
  ['```sh\necho فارسی\n```', 'ltr'],
  ['```sh\npwd\n```\n\nگزارش', 'rtl'],
  ['<https://example.org> گزارش', 'rtl'],
  ['Run the command `echo سلام`', 'ltr']
])('directs mobile Markdown prose in %s', (source, direction) => {
  expect(markdownProseDirection(parseMobileMarkdownTree(source, false).children)).toBe(direction)
})

it.each([
  ['*\n\n**گزارش', false, '*\n\n**گزارش**'],
  ['**گزارش**', false, '**گزارش**'],
  ['متن \\(x * y', true, 'متن \\(x * y'],
  ['$$\nx * y', true, '$$\nx * y'],
  ['', false, '']
] as const)('closes only the streamed prose tail of %s', (source, chatMath, expected) => {
  expect(withLastBlockClosed(source, markdownTokens(source, { chatMath }), chatMath)).toBe(expected)
  expect(parseMobileMarkdownTree(source, true, chatMath)).toEqual(
    parseMobileMarkdownTree(expected, false, chatMath)
  )
})

it('keeps trailing nodes beyond the prose budget from changing a preview', () => {
  expect(
    markdownProseDirection([
      { type: 'text', value: '1'.repeat(2000) },
      { type: 'text', value: 'گزارش' }
    ])
  ).toBe('ltr')
})
