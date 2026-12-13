import React, { createContext, useContext } from 'react'
import type { Element, ElementContent, Root } from 'hast'
import type { Components } from 'react-markdown'
import {
  DIRECTION_SAMPLE_CHARS,
  type TextDirection
} from '../../../../shared/text/first-strong-text-direction'
import { orderedListWideNumberIndent } from './markdown-ordered-list-indent'
import {
  chatLineTurnDirection,
  detectChatProseDirection,
  detectMarkdownTextDirection
} from '../../../../shared/text/markdown-prose-direction'
import { markdownChildrenWithBreaks } from './markdown-break-children'

export { detectChatProseDirection, detectMarkdownTextDirection }

const SKIPPED_DIRECTION_TAGS = new Set(['code', 'pre', 'svg', 'style', 'script'])
const BLOCK_SEPARATOR_TAGS = new Set([
  'br',
  'p',
  'li',
  'tr',
  'td',
  'th',
  'div',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol'
])

function isMathElement(node: Element): boolean {
  if (node.properties.dataChatMath !== undefined) {
    return true
  }
  const className = node.properties.className
  if (!Array.isArray(className)) {
    return false
  }
  return className.some(
    (name) =>
      name === 'katex' ||
      name === 'katex-display' ||
      name === 'math-inline' ||
      name === 'math-display'
  )
}

/** Returns the sample budget left; 0 stops the walk. */
function collectProseText(
  node: Element,
  parts: string[],
  skipNestedLists: boolean,
  budget: number
): number {
  for (const child of node.children) {
    if (budget <= 0) {
      return 0
    }
    if (child.type === 'text') {
      if (child.value.length >= budget) {
        parts.push(child.value.slice(0, budget))
        return 0
      }
      if (child.value) {
        parts.push(child.value)
        budget -= child.value.length
      } else {
        budget -= 1
      }
      continue
    }
    budget -= 1
    if (child.type !== 'element') {
      continue
    }
    if (
      SKIPPED_DIRECTION_TAGS.has(child.tagName) ||
      (skipNestedLists && (child.tagName === 'ul' || child.tagName === 'ol')) ||
      isMathElement(child)
    ) {
      continue
    }
    if (child.tagName === 'br') {
      parts.push(' ')
      continue
    }
    const before = parts.length
    budget = collectProseText(child, parts, skipNestedLists, budget)
    if (budget === 0) {
      return 0
    }
    if (parts.length > before && BLOCK_SEPARATOR_TAGS.has(child.tagName)) {
      parts.push(' ')
      budget -= 1
    }
  }
  return budget
}

/** The element's prose, without code, math and (optionally) nested lists, up to the sample size. */
export function markdownNodeProseText(node: Element, skipNestedLists = false): string {
  const parts: string[] = []
  collectProseText(node, parts, skipNestedLists, DIRECTION_SAMPLE_CHARS)
  return parts.join('')
}

export function markdownNodeDirection(
  node?: Element,
  options?: { skipNestedLists?: boolean; chatProse?: boolean }
): TextDirection | undefined {
  if (!node) {
    return undefined
  }
  const explicit = node.properties.dir
  if (explicit === 'ltr' || explicit === 'rtl') {
    return explicit
  }
  const text = markdownNodeProseText(node, options?.skipNestedLists === true)
  return options?.chatProse ? detectChatProseDirection(text) : detectMarkdownTextDirection(text)
}

const MarkdownListDirectionContext = createContext<TextDirection | undefined>(undefined)

// Structural blocks set their own direction. Media stays in the run: every image renderer emits
// phrasing elements, inline fallbacks must keep reading order, and block-displayed ones lay out
// against the <li> either way.
const BLOCK_TAGS = new Set([
  'p',
  'pre',
  'ul',
  'ol',
  'blockquote',
  'table',
  'hr',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'details',
  'summary',
  'dl',
  'section',
  'figure'
])

/** Stays outside a run: blocks, display math and the task checkbox, plus <br> so each line isolates.
 *  Known limit: a block inside a phrasing element (raw HTML such as `<a><div>`) stays in the run and
 *  takes the item's direction from it. */
function endsInlineRun(child: Element): boolean {
  const className = child.properties.className
  return (
    BLOCK_TAGS.has(child.tagName) ||
    child.tagName === 'input' ||
    child.tagName === 'br' ||
    child.properties.dataMathDisplay !== undefined ||
    (Array.isArray(className) && className.includes('block'))
  )
}

/** Whitespace, including the word groups streaming wraps it in. */
function isBlank(child: ElementContent): boolean {
  if (child.type === 'text') {
    return child.value.trim() === ''
  }
  return child.type === 'element' && child.tagName === 'span' && child.children.every(isBlank)
}

function isCheckbox(node: ElementContent | undefined): boolean {
  return node?.type === 'element' && node.tagName === 'input' && node.properties.type === 'checkbox'
}

function splitCheckboxGap(node: Root | Element): void {
  for (const child of node.children) {
    if (child.type === 'element' && child.tagName !== 'code' && child.tagName !== 'pre') {
      splitCheckboxGap(child)
    }
  }
  if (node.type !== 'element' || node.tagName !== 'li') {
    return
  }
  for (let index = node.children.length - 1; index > 0; index--) {
    const text = node.children[index]
    const gap = text.type === 'text' ? /^\s+/.exec(text.value)?.[0] : undefined
    if (
      text.type !== 'text' ||
      !gap ||
      gap.length === text.value.length ||
      !isCheckbox(node.children[index - 1])
    ) {
      continue
    }
    // Why: a markdown task's gap is synthetic and its text arrives unpositioned; only raw HTML text
    // has a start, and only a space/tab gap keeps its line and column when shifted.
    const { start, end } = text.position ?? {}
    const at =
      start?.offset === undefined || end === undefined || !/^[ \t]+$/.test(gap)
        ? undefined
        : { ...start, column: start.column + gap.length, offset: start.offset + gap.length }
    node.children.splice(
      index,
      1,
      { type: 'text', value: gap, ...(start && at ? { position: { start, end: at } } : {}) },
      {
        type: 'text',
        value: text.value.slice(gap.length),
        ...(at && end ? { position: { start: at, end } } : {})
      }
    )
  }
}

/** Gives the space after a task checkbox its own text node (also before words fade), so it stays in
 *  the list's direction beside the checkbox instead of moving to the far end of an isolated run. */
export function rehypeTaskCheckboxGap(): (tree: Root) => void {
  return (tree) => splitCheckboxGap(tree)
}

/** Groups each run of inline children in a span, isolated in `dir` when the item opposes its list.
 *  Why always a span: a streamed sibling can flip the list's direction, and a span that only gains
 *  or loses `dir` keeps its words mounted, so their fade does not replay and a selection holds.
 *  Known limit: the span takes `:first-child`, so a block after text (`- Intro\n  ## Next`) keeps
 *  the top margin it would have dropped. */
function inlineRuns(
  node: Element,
  children: React.ReactNode,
  dir: TextDirection | undefined,
  /** Chat items: the direction a line has unless it reads the other way and becomes its own block. */
  lineBase?: TextDirection
): React.ReactNode {
  const parts = markdownChildrenWithBreaks(node, children)
  if (!parts) {
    return children
  }
  const out: React.ReactNode[] = []
  let run: React.ReactNode[] = []
  let runSources: ElementContent[] = []
  let runs = 0
  const flush = (lineBreak?: React.ReactNode): boolean => {
    const text = lineBase ? markdownNodeProseText({ ...node, children: runSources }) : ''
    const own = lineBase ? chatLineTurnDirection(text, lineBase) : undefined
    const turns = own !== undefined
    if (run.length > 0) {
      out.push(
        <span
          key={`inline-run-${runs++}`}
          dir={turns ? own : dir}
          className={turns ? 'block text-start' : undefined}
        >
          {run}
          {turns ? lineBreak : null}
        </span>
      )
    }
    run = []
    runSources = []
    return turns
  }
  for (const { source, rendered } of parts) {
    if (source.type === 'element' && endsInlineRun(source)) {
      // Why: a break after a block line would add an empty row, so it ends that line's span.
      const kept = flush(source.tagName === 'br' ? rendered : undefined)
      if (!kept || source.tagName !== 'br') {
        out.push(rendered)
      }
    } else if (run.length === 0 && isBlank(source)) {
      // Leading whitespace (the checkbox gap, a loose item's newlines) stays in the list's direction.
      out.push(rendered)
    } else {
      run.push(rendered)
      runSources.push(source)
    }
  }
  flush()
  return out
}

export function MarkdownList({
  tag,
  node,
  children,
  ...rest
}: {
  tag: 'ul' | 'ol'
  node?: Element
  children?: React.ReactNode
} & Omit<React.ComponentPropsWithoutRef<'ol'>, 'dir' | 'children'>): React.JSX.Element {
  const dir = markdownNodeDirection(node)
  const content = (
    <MarkdownListDirectionContext.Provider value={dir}>
      {children}
    </MarkdownListDirectionContext.Provider>
  )
  const wideNumberIndent = tag === 'ol' ? orderedListWideNumberIndent(node) : undefined
  return tag === 'ol' ? (
    <ol
      {...rest}
      dir={dir}
      style={
        wideNumberIndent ? { ...rest.style, paddingInlineStart: wideNumberIndent } : rest.style
      }
    >
      {content}
    </ol>
  ) : (
    <ul {...rest} dir={dir}>
      {content}
    </ul>
  )
}

/** A list item's children grouped into direction runs, and how its text aligns inside the list.
 *  The <li> itself keeps the list's direction so its marker, number and checkbox stay on the
 *  list's edge. */
export function useMarkdownListItemContent(
  node: Element | undefined,
  children: React.ReactNode,
  chatProse: boolean
): {
  alignClassName: string | undefined
  listDir: TextDirection | undefined
  content: React.ReactNode
} {
  const listDir = useContext(MarkdownListDirectionContext)
  const itemDir = markdownNodeDirection(node, { skipNestedLists: true, chatProse })
  const mixedInList = itemDir !== undefined && listDir !== undefined && itemDir !== listDir
  return {
    listDir,
    alignClassName: chatProse ? (mixedInList ? 'text-end' : 'text-start') : undefined,
    content: node
      ? inlineRuns(
          node,
          children,
          mixedInList ? itemDir : undefined,
          chatProse ? (mixedInList ? itemDir : (listDir ?? itemDir)) : undefined
        )
      : children
  }
}

export function MarkdownListItem({
  node,
  value,
  className,
  chatProse = false,
  children
}: {
  node?: Element
  value?: React.ComponentPropsWithoutRef<'li'>['value']
  className: string
  chatProse?: boolean
  children?: React.ReactNode
}): React.JSX.Element {
  const { alignClassName, content } = useMarkdownListItemContent(node, children, chatProse)
  return (
    <li value={value} className={alignClassName ? `${className} ${alignClassName}` : className}>
      {content}
    </li>
  )
}

export const MARKDOWN_TABLE_CELL_COMPONENTS: Pick<Components, 'th' | 'td'> = {
  th: ({ node, style, colSpan, rowSpan, children }) => (
    <th dir={markdownNodeDirection(node)} style={style} colSpan={colSpan} rowSpan={rowSpan}>
      {children}
    </th>
  ),
  td: ({ node, style, colSpan, rowSpan, children }) => (
    <td dir={markdownNodeDirection(node)} style={style} colSpan={colSpan} rowSpan={rowSpan}>
      {children}
    </td>
  )
}
