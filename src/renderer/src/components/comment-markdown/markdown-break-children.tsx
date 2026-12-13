import { cloneElement, isValidElement, type ReactNode } from 'react'
import type { Element, ElementContent } from 'hast'

type MarkdownChild = { source: ElementContent; rendered: ReactNode }

export function markdownChildrenWithBreaks(
  node: Element,
  children: ReactNode
): MarkdownChild[] | undefined {
  const rendered = Array.isArray(children) ? children : children === undefined ? [] : [children]
  const sources = node.children.filter((child) => child.type === 'element' || child.type === 'text')
  if (sources.length !== rendered.length) {
    return undefined
  }
  const out: MarkdownChild[] = []
  for (const [index, source] of sources.entries()) {
    const child = rendered[index]
    if (
      source.type !== 'element' ||
      !source.children.length ||
      !isValidElement<{ children?: ReactNode; node?: Element; id?: string }>(child)
    ) {
      out.push({ source, rendered: child })
      continue
    }
    const nested = markdownChildrenWithBreaks(source, child.props.children)
    if (!nested?.some(({ source: item }) => isMarkdownBreak(item))) {
      out.push({ source, rendered: child })
      continue
    }
    let start = 0
    for (let end = 0; end <= nested.length; end++) {
      const next = nested[end]
      if (next && !isMarkdownBreak(next.source)) {
        continue
      }
      if (start < end) {
        const segment = nested.slice(start, end)
        const fragment = { ...source, children: segment.map((item) => item.source) }
        out.push({
          source: fragment,
          rendered: cloneElement(
            child,
            {
              ...(child.props.node ? { node: fragment } : {}),
              ...(start ? { key: `${child.key ?? index}:line:${start}`, id: undefined } : {})
            },
            segment.map((item) => item.rendered)
          )
        })
      }
      if (next) {
        out.push(next)
      }
      start = end + 1
    }
  }
  return out
}

export function isMarkdownBreak(child: ElementContent): boolean {
  return child.type === 'element' && child.tagName === 'br'
}
