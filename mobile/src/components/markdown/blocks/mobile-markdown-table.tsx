import type { Nodes, Table } from 'mdast'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { mobileMathMeasureText } from '../math/mobile-markdown-math-nodes'
import {
  DEFAULT_MARKDOWN_TONE,
  markdownLayoutDirection,
  markdownProseTextStyle,
  scaledMarkdownText
} from '../mobile-markdown-styles'
import { MarkdownText } from '../mobile-markdown-text'
import { renderInline, type MarkdownInlineContext } from '../parsing/mobile-markdown-inline'
import { plainText } from '../parsing/mobile-markdown-plain-text'
import {
  mobileMarkdownTableColumnWidths,
  TABLE_MEASURED_TEXT_SIZE
} from './mobile-markdown-table-columns'
import { MobileMarkdownTable } from './MobileMarkdownTable'

type MarkdownTableContext = MarkdownInlineContext & {
  lineSpacing: number
  fontFamily?: string
}

/** What a cell draws, with each formula as wide as it typesets rather than as its TeX. */
function cellText(node: Nodes): string {
  if (node.type === 'inlineMath') {
    return mobileMathMeasureText(node.value)
  }
  return 'children' in node ? node.children.map(cellText).join('') : plainText(node)
}

export function renderTable(node: Table, key: number, ctx: MarkdownTableContext): ReactNode {
  const { styles } = ctx
  const rows = node.children.map((row) => row.children)
  // Rows lay out independently, so a shared width per column is what lines them up.
  const columnWidths = mobileMarkdownTableColumnWidths(
    rows.map((cells) => cells.map(cellText)),
    (ctx.textScale * styles.tableCell.fontSize) / TABLE_MEASURED_TEXT_SIZE
  )
  // A table keeps its own dark surface, so its spans keep the default palette.
  const cellCtx = { ...ctx, tone: DEFAULT_MARKDOWN_TONE }
  return (
    <MobileMarkdownTable
      key={key}
      styles={styles}
      style={ctx.chatBidi && markdownLayoutDirection.ltr}
    >
      <View style={styles.table}>
        {rows.map((cells, rowIndex) => (
          <View key={rowIndex} style={styles.tableRow}>
            {columnWidths.map((width, cellIndex) => {
              const children = cells[cellIndex]?.children ?? []
              const proseStyle = markdownProseTextStyle(ctx.chatBidi, children)
              return (
                <MarkdownText
                  key={cellIndex}
                  selectable
                  style={[
                    styles.tableCell,
                    rowIndex === 0 ? styles.tableHeader : null,
                    cellIndex === columnWidths.length - 1 ? styles.tableCellLastColumn : null,
                    rowIndex === rows.length - 1 ? styles.tableCellLastRow : null,
                    scaledMarkdownText(styles.tableCell, ctx.textScale, ctx.lineSpacing),
                    ctx.fontFamily ? { fontFamily: ctx.fontFamily } : null,
                    proseStyle,
                    { width, textAlign: node.align?.[cellIndex] ?? proseStyle?.textAlign ?? 'left' }
                  ]}
                >
                  {renderInline(children, cellCtx)}
                </MarkdownText>
              )
            })}
          </View>
        ))}
      </View>
    </MobileMarkdownTable>
  )
}
