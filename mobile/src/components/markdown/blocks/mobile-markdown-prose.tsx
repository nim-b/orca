import { View } from 'react-native'
import type { PhrasingContent } from 'mdast'
import {
  chatLineTurnDirection,
  detectChatProseDirection
} from '../../../../../src/shared/text/markdown-prose-direction'
import { MarkdownText } from '../mobile-markdown-text'
import { markdownLtrText, markdownRtlText } from '../mobile-markdown-text-styles'
import { markdownProseSample } from '../parsing/mobile-markdown-direction'
import { renderInline, type MarkdownInlineContext } from '../parsing/mobile-markdown-inline'
import type { ParagraphText } from './mobile-markdown-blocks'

type ProseLine = { start: number; nodes: PhrasingContent[] }

function splitLines(children: PhrasingContent[], cursor = { offset: 0 }): ProseLine[] {
  let line: ProseLine = { start: cursor.offset, nodes: [] }
  const lines = [line]
  const startLine = (start: number): void => {
    line = { start, nodes: [] }
    lines.push(line)
  }
  for (const node of children) {
    if (node.type === 'break') {
      startLine(++cursor.offset)
    } else if (node.type === 'text' && node.value.includes('\n')) {
      for (const [index, value] of node.value.split('\n').entries()) {
        if (index > 0) {
          startLine(++cursor.offset)
        }
        if (value) {
          line.nodes.push({ ...node, value })
          cursor.offset += value.length
        }
      }
    } else if ('children' in node) {
      const nested = splitLines(node.children, cursor)
      if (nested.length === 1) {
        line.nodes.push(node)
        continue
      }
      for (const [index, segment] of nested.entries()) {
        if (index > 0) {
          startLine(segment.start)
        }
        if (segment.nodes.length) {
          line.nodes.push({ ...node, children: segment.nodes })
        }
      }
    } else {
      line.nodes.push(node)
      cursor.offset += node.type === 'text' ? node.value.length : 1
    }
  }
  return lines
}

export function renderMobileMarkdownProse(
  children: PhrasingContent[],
  key: number,
  ctx: MarkdownInlineContext,
  text: ParagraphText
): React.JSX.Element {
  const lines = ctx.chatBidi ? splitLines(children) : []
  const samples = lines.map((line) => markdownProseSample(line.nodes))
  const base = samples.length
    ? (detectChatProseDirection(samples[0]) ?? detectChatProseDirection(samples.join(' ')) ?? 'ltr')
    : undefined
  const directions = samples.map((sample) => chatLineTurnDirection(sample, base) ?? base)
  const split = directions.some((dir) => dir !== base)
  if (!split) {
    return (
      <MarkdownText
        key={key}
        selectable={text.selectable}
        style={[
          text.style,
          base === 'rtl' ? markdownRtlText : base === 'ltr' ? markdownLtrText : null
        ]}
      >
        {renderInline(children, ctx)}
      </MarkdownText>
    )
  }
  return (
    <View key={key}>
      {lines.map((line, index) => (
        <MarkdownText
          key={line.start}
          selectable={text.selectable}
          style={[text.style, directions[index] === 'rtl' ? markdownRtlText : markdownLtrText]}
        >
          {line.nodes.length ? renderInline(line.nodes, ctx) : ' '}
        </MarkdownText>
      ))}
    </View>
  )
}
