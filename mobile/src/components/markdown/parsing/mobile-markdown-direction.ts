import type { Link, Nodes } from 'mdast'
import { DIRECTION_SAMPLE_CHARS } from '../../../../../src/shared/text/first-strong-text-direction'
import { detectChatProseDirection } from '../../../../../src/shared/text/markdown-prose-direction'
import { isDetectedNativeChatPathLink } from '../../../../../src/shared/native-chat/file-access/native-chat-file-link-tree'
import { detectFilePathSegments, isFilePathCodeSpan } from '../links/markdown-file-path-detection'
import { routeMarkdownHref } from '../links/markdown-href-routing'
import { plainText } from './mobile-markdown-plain-text'

export type MarkdownDirection = 'ltr' | 'rtl'

const urlScheme = /^(?:[a-z][a-z\d+.-]*:\/\/|mailto:)/i

export function isTechnicalMarkdownLink(node: Link, label: string): boolean {
  if (
    node.data?.autolink ||
    isDetectedNativeChatPathLink(node) ||
    (node.children.length === 1 && node.children[0]?.type === 'inlineCode')
  ) {
    return true
  }
  if (/\s/.test(label) || !label) {
    return false
  }
  if (urlScheme.test(label)) {
    return true
  }
  return isFilePathCodeSpan(label) && routeMarkdownHref(node.url).kind === 'file'
}

export function markdownProseDirection(content: string | readonly Nodes[]): MarkdownDirection {
  return (
    detectChatProseDirection(
      typeof content === 'string' ? content : markdownProseSample(content)
    ) ?? 'ltr'
  )
}

/** Collect visible Markdown prose without code, math, URLs or paths. */
export function markdownProseSample(content: readonly Nodes[]): string {
  const parts: string[] = []
  let budget = DIRECTION_SAMPLE_CHARS
  const append = (text: string): void => {
    parts.push(text.slice(0, budget))
    budget -= Math.min(text.length, budget)
  }
  function scan(node: Nodes): void {
    budget--
    switch (node.type) {
      case 'code':
      case 'inlineCode':
      case 'inlineMath':
      case 'math':
      case 'definition':
      case 'yaml':
        append(' ')
        return
      case 'link': {
        const label = plainText(node)
        append(isTechnicalMarkdownLink(node, label) ? ' ' : label)
        return
      }
      case 'htmlSpan':
        if (node.tag !== 'kbd') {
          scanNodes(node.children)
        } else {
          append(' ')
        }
        return
      case 'paragraph':
      case 'heading':
        append(' ')
        scanNodes(node.children)
        return
      case 'break':
        append(' ')
        return
      case 'text':
        for (const segment of detectFilePathSegments(node.value.slice(0, budget))) {
          append(segment.type === 'text' ? segment.value : ' ')
        }
        return
      default:
        if ('children' in node) {
          scanNodes(node.children)
        } else {
          append(plainText(node))
        }
    }
  }
  function scanNodes(nodes: readonly Nodes[]): void {
    for (const node of nodes) {
      if (budget <= 0) {
        break
      }
      scan(node)
    }
  }
  scanNodes(content)
  return parts.join('')
}
