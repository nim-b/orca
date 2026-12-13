import React from 'react'
import type { Element } from 'hast'
import {
  chatLineTurnDirection,
  detectChatProseDirection
} from '../../../../shared/text/markdown-prose-direction'
import { isMarkdownBreak, markdownChildrenWithBreaks } from './markdown-break-children'
import { markdownNodeDirection, markdownNodeProseText } from './markdown-text-direction'

/** A chat paragraph whose lines each take their own direction: the first line sets the
 *  paragraph's, and a later line that reads the other way becomes its own block.
 *  Why the first line stays unwrapped and later ones always get a span: streamed words keep their
 *  parents, so their fade does not replay and a selection holds when a line's direction settles. */
export function MarkdownChatParagraph({
  node,
  children,
  ...rest
}: {
  node?: Element
  children?: React.ReactNode
} & Omit<React.ComponentPropsWithoutRef<'p'>, 'dir' | 'children'>): React.JSX.Element {
  const explicit = node?.properties.dir
  const parts =
    node && explicit !== 'ltr' && explicit !== 'rtl'
      ? markdownChildrenWithBreaks(node, children)
      : undefined
  const firstBreak = parts?.findIndex(({ source }) => isMarkdownBreak(source)) ?? -1
  if (!node || !parts || firstBreak === -1) {
    return (
      <p {...rest} dir={markdownNodeDirection(node, { chatProse: true })}>
        {children}
      </p>
    )
  }
  const firstLine = parts.slice(0, firstBreak + 1)
  const base =
    detectChatProseDirection(
      markdownNodeProseText({ ...node, children: firstLine.map((part) => part.source) })
    ) ?? markdownNodeDirection(node, { chatProse: true })
  const out = firstLine.map((part) => part.rendered)
  let start = firstBreak + 1
  for (let index = start; index < parts.length; index++) {
    if (!isMarkdownBreak(parts[index].source) && index + 1 < parts.length) {
      continue
    }
    const line = parts.slice(start, index + 1)
    const dir = chatLineTurnDirection(
      markdownNodeProseText({ ...node, children: line.map((part) => part.source) }),
      base
    )
    out.push(
      <span key={`line-${start}`} dir={dir} className={dir ? 'block' : undefined}>
        {line.map((part) => part.rendered)}
      </span>
    )
    start = index + 1
  }
  return (
    <p {...rest} dir={base}>
      {out}
    </p>
  )
}
