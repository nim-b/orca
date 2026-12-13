import { renderImageParagraph } from './mobile-markdown-image-paragraph'
import {
  mobileMarkdownBlockIsLiteral,
  mobileMarkdownNestedBlocks,
  mobileMarkdownParagraphImages
} from './mobile-markdown-image-placement'
import type { Code, List, RootContent } from 'mdast'
import { Fragment, type ReactNode } from 'react'
import { Square, SquareCheck } from 'lucide-react-native'
import {
  Platform,
  Pressable,
  Text as NativeText,
  View,
  type StyleProp,
  type TextStyle
} from 'react-native'
import type { NativeChatVisualDirective } from '../../../../../src/shared/native-chat/visuals/native-chat-visual-directive'
import { isMobileMermaidLanguage } from './mobile-mermaid-language'
import { renderMobileMarkdownCarouselCode } from './MobileMarkdownImageCarousel'
import { renderTable } from './mobile-markdown-table'
import {
  mobileMarkdownCardPlaceholderIndex,
  mobileMarkdownVisualPlaceholderIndex
} from './mobile-markdown-visual-lines'
import { MobileMarkdownBotCard } from './MobileMarkdownBotCard'
import type { NativeChatDirectiveBotCard } from '../../../../../src/shared/native-chat/bot-cards/native-chat-bot-card-kind'
import {
  openMarkdownHref,
  renderInline,
  type MarkdownInlineContext
} from '../parsing/mobile-markdown-inline'
import { renderMobileMarkdownProse } from './mobile-markdown-prose'
import {
  markdownLayoutDirection,
  markdownLtrText,
  markdownProseTextStyle,
  scaledMarkdownText
} from '../mobile-markdown-styles'
import { MarkdownText } from '../mobile-markdown-text'
import { codeFenceClosed } from './mobile-markdown-code-nodes'
import { listNumberColumn, listItemReadsRtl } from './mobile-markdown-list-item-direction'
import { markdownProseDirection } from '../parsing/mobile-markdown-direction'
import { plainText } from '../parsing/mobile-markdown-plain-text'
import { MermaidDiagram } from '../../mermaid/MermaidDiagram'
import { MobileMarkdownCallout } from './MobileMarkdownCallout'
import { MobileMarkdownCodeBlock } from './MobileMarkdownCodeBlock'
import { MobileMarkdownDetails } from './MobileMarkdownDetails'
import { MobileMarkdownMath } from '../math/MobileMarkdownMath'
import { drawnBlock } from './mobile-markdown-drawn-blocks'
import type { Translate } from '../../../i18n/mobile-i18n'
import { pressedStyle, type MobilePalette } from '../../../theme/mobile-theme'

/** Prose base size — passed to MermaidDiagram fallback mono text. */
const MERMAID_BASE = 13

/** A field added here is compared in mobile-markdown-drawn-blocks' `sameContext` too. */
export type MarkdownBlockContext = MarkdownInlineContext & {
  colors: MobilePalette
  t: Translate
  /** The text is still arriving: a diagram stays code until it stops. */
  growing: boolean
  /** Multiplies prose line heights; code keeps its own. */
  lineSpacing: number
  /** The prose's face; undefined keeps the system font. */
  fontFamily?: string
  listText: StyleProp<TextStyle>
  listMarker: StyleProp<TextStyle>
  /** Interactive children own their touches and must forward the row action. */
  rowLongPress?: () => void
  directives: readonly NativeChatVisualDirective[]
  /** Bot cards the reply's lines name, by their placeholder index. */
  cards: readonly NativeChatDirectiveBotCard[]
  /** Null or undefined leaves the image a link. */
  renderImage?: (href: string, alt: string, width?: number) => ReactNode
  renderVisual?: (directive: NativeChatVisualDirective, index: number) => ReactNode
  mermaidOccurrences: Map<string, number>
}

/** How a paragraph draws in the container holding it. */
export type ParagraphText = { style: StyleProp<TextStyle>; selectable: boolean }

function renderCode(node: Code, key: number, ctx: MarkdownBlockContext): ReactNode {
  // Keep streaming/unclosed Mermaid fences as code; per-tick WebView mounts would reload document up to 20x/sec. Render diagram only once complete.
  const closed = codeFenceClosed(node)
  if (!ctx.growing && closed && isMobileMermaidLanguage(node.lang ?? undefined)) {
    const occurrence = ctx.mermaidOccurrences.get(node.value) ?? 0
    ctx.mermaidOccurrences.set(node.value, occurrence + 1)
    return (
      <MermaidDiagram key={`${node.value}:${occurrence}`} source={node.value} base={MERMAID_BASE} />
    )
  }
  return (
    (!ctx.growing && closed
      ? renderMobileMarkdownCarouselCode(node.lang, node.value, key, ctx.renderImage)
      : null) ?? (
      <MobileMarkdownCodeBlock
        key={key}
        code={node.value}
        language={node.lang ?? undefined}
        codeText={ctx.styles.codeText}
        textScale={ctx.textScale}
        chatBidi={ctx.chatBidi}
        sourceLine={node.position?.start.line}
        streaming={ctx.growing && !closed}
      />
    )
  )
}

const rtlListMarker = { ...markdownLtrText, textAlign: 'right' } as const

function renderList(node: List, key: number, ctx: MarkdownBlockContext, depth: number): ReactNode {
  const { styles, colors } = ctx
  const nested = mobileMarkdownNestedBlocks(node, depth)
  const itemText: ParagraphText = { style: ctx.listText, selectable: true }
  const markerSize = styles.markerIcon.width * ctx.textScale
  const numberSize = styles.listMarker.fontSize * ctx.textScale
  return (
    <View key={key} style={styles.list}>
      {node.children.map((item, itemIndex) => {
        const itemBody = nested[itemIndex]!
        const direction = ctx.chatBidi ? markdownProseDirection(itemBody.nodes) : null
        const rtl = !direction && listItemReadsRtl(itemBody, ctx.renderImage)
        const numbers = listNumberColumn(node, numberSize, rtl)
        const bidiMarker = direction && (direction === 'rtl' ? rtlListMarker : markdownLtrText)
        const itemStyle = direction ? markdownLayoutDirection[direction] : rtl && styles.listItemRtl
        return (
          <View key={itemIndex} style={[styles.listItem, itemStyle]}>
            {item.checked == null ? (
              <NativeText style={[ctx.listMarker, bidiMarker, numbers]}>
                {node.ordered ? `${item.data?.value ?? (node.start ?? 1) + itemIndex}.` : '•'}
              </NativeText>
            ) : (
              // A GitHub task's read-only box, centred on the item's first line.
              <View
                // ARIA props, which react-native-web reads too; a read-only box takes no keyboard stop.
                accessible
                focusable={false}
                role="checkbox"
                aria-checked={Boolean(item.checked)}
                aria-disabled
                style={[
                  styles.taskMarker,
                  { height: styles.listText.lineHeight * ctx.textScale * ctx.lineSpacing }
                ]}
              >
                {item.checked ? (
                  <SquareCheck size={markerSize} color={colors.accentBlue} strokeWidth={2} />
                ) : (
                  <Square size={markerSize} color={colors.textSecondary} strokeWidth={2} />
                )}
              </View>
            )}
            <View style={styles.listItemBody}>
              {renderBlocks(itemBody.nodes, ctx, itemText, itemBody.depth)}
            </View>
          </View>
        )
      })}
    </View>
  )
}

function renderBlock(
  node: RootContent,
  key: number,
  ctx: MarkdownBlockContext,
  text: ParagraphText,
  depth: number
): ReactNode {
  const { styles, t } = ctx
  if (mobileMarkdownBlockIsLiteral(node, depth)) {
    const literal = plainText(node)
    return (
      <MarkdownText
        key={key}
        selectable={text.selectable}
        style={[text.style, markdownProseTextStyle(ctx.chatBidi, literal)]}
      >
        {literal}
      </MarkdownText>
    )
  }
  const nested = mobileMarkdownNestedBlocks(node, depth)[0]
  switch (node.type) {
    case 'paragraph': {
      const [only] = node.children
      const placeholder = node.children.length === 1 && only?.type === 'text' ? only.value : ''
      const visual = mobileMarkdownVisualPlaceholderIndex(placeholder, ctx.directives.length)
      const cardIndex = mobileMarkdownCardPlaceholderIndex(placeholder, ctx.cards.length)
      const card = cardIndex === null ? undefined : ctx.cards[cardIndex]
      if (card) {
        return <MobileMarkdownBotCard key={`card:${cardIndex}`} card={card} text={text} />
      }
      if (visual !== null) {
        const directive = ctx.directives[visual]
        return directive && ctx.renderVisual ? (
          <Fragment key={`visual:${visual}:${directive.file}`}>
            {ctx.renderVisual(directive, visual)}
          </Fragment>
        ) : null
      }
      const withImages = renderImageParagraph(
        node.children,
        mobileMarkdownParagraphImages(node, depth),
        key,
        ctx,
        text
      )
      if (withImages) {
        return withImages
      }
      if (node.children.length === 1 && only?.type === 'image' && /^https?:\/\//i.test(only.url)) {
        const label = only.alt || t('components.markdownBlocks.openImage', 'Open image')
        return (
          <Pressable
            key={key}
            style={({ pressed }) => [styles.imageFrame, pressed && pressedStyle]}
            onPress={() => openMarkdownHref(only.url, ctx)}
            onLongPress={ctx.rowLongPress}
          >
            <NativeText
              style={[styles.paragraph, styles.link, markdownProseTextStyle(ctx.chatBidi, label)]}
            >
              {label}
            </NativeText>
            <NativeText
              style={[styles.imageCaption, ctx.chatBidi && markdownLtrText]}
              numberOfLines={1}
            >
              {only.url}
            </NativeText>
          </Pressable>
        )
      }
      return renderMobileMarkdownProse(node.children, key, ctx, text)
    }
    case 'heading':
      return (
        <MarkdownText
          key={key}
          selectable
          style={[
            styles.heading,
            depth === 0 && key > 0 ? styles.headingSpacing : null,
            node.depth === 1 ? styles.headingTitle : node.depth === 2 ? styles.headingLarge : null,
            scaledMarkdownText(
              node.depth === 1
                ? styles.headingTitle
                : node.depth === 2
                  ? styles.headingLarge
                  : styles.heading,
              ctx.textScale,
              ctx.lineSpacing
            ),
            ctx.fontFamily ? { fontFamily: ctx.fontFamily } : null,
            ctx.tone.heading ?? ctx.tone.text,
            markdownProseTextStyle(ctx.chatBidi, node.children)
          ]}
        >
          {renderInline(node.children, ctx)}
        </MarkdownText>
      )
    case 'blockquote': {
      const direction = ctx.chatBidi ? markdownProseDirection(nested!.nodes) : null
      const webDirection = direction && Platform.OS === 'web' ? { dir: direction } : {}
      // A GitHub alert's body is ordinary text, not a muted quote.
      return node.data?.callout ? (
        <MobileMarkdownCallout
          key={key}
          kind={node.data.callout}
          styles={styles}
          textScale={ctx.textScale}
        >
          {renderBlocks(nested!.nodes, ctx, { style: text.style, selectable: true }, nested!.depth)}
        </MobileMarkdownCallout>
      ) : (
        <View
          key={key}
          {...webDirection}
          style={[
            styles.quote,
            direction ? styles.chatQuoteRail : styles.quoteRail,
            direction && markdownLayoutDirection[direction]
          ]}
        >
          {renderBlocks(
            nested!.nodes,
            ctx,
            {
              style: [
                styles.quoteText,
                scaledMarkdownText(styles.quoteText, ctx.textScale, ctx.lineSpacing),
                ctx.fontFamily ? { fontFamily: ctx.fontFamily } : null,
                ctx.tone.secondary
              ],
              selectable: true
            },
            nested!.depth
          )}
        </View>
      )
    }
    case 'code':
      return renderCode(node, key, ctx)
    case 'math':
      return (
        <MobileMarkdownMath
          key={key}
          value={node.value}
          source={node.source}
          display
          githubSizes={!ctx.chatMath}
          style={text.style}
        />
      )
    case 'list':
      return renderList(node, key, ctx, depth)
    case 'table':
      return renderTable(node, key, ctx)
    case 'thematicBreak':
      return <View key={key} style={styles.rule} />
    case 'details': {
      const defaultSummary =
        node.summary.length === 0 ? t('pullRequest.markdownBlocks.details', 'Details') : null
      return (
        <MobileMarkdownDetails
          key={key}
          open={node.open}
          summaryStyle={[
            text.style,
            markdownProseTextStyle(ctx.chatBidi, defaultSummary ?? node.summary)
          ]}
          summary={defaultSummary ?? renderInline(node.summary, ctx)}
        >
          {renderBlocks(nested!.nodes, ctx, text, nested!.depth)}
        </MobileMarkdownDetails>
      )
    }
    case 'footnoteDefinition': {
      const rtl = listItemReadsRtl(nested!, ctx.renderImage)
      return (
        <View key={key} style={[styles.listItem, rtl && styles.listItemRtl]}>
          <NativeText style={[ctx.listMarker, rtl && styles.listMarkerRtl]}>
            {`${node.label ?? node.identifier}.`}
          </NativeText>
          <View style={styles.listItemBody}>
            {renderBlocks(
              nested!.nodes,
              ctx,
              { style: ctx.listText, selectable: true },
              nested!.depth
            )}
          </View>
        </View>
      )
    }
    case 'html':
      return (
        <MarkdownText
          key={key}
          selectable={text.selectable}
          style={[text.style, markdownProseTextStyle(ctx.chatBidi, node.value)]}
        >
          {node.value}
        </MarkdownText>
      )
    // Inline content never sits at block level in a parsed tree; drawn as text if it does.
    case 'break':
    case 'delete':
    case 'emphasis':
    case 'footnoteReference':
    case 'image':
    case 'imageReference':
    case 'inlineCode':
    case 'inlineMath':
    case 'link':
    case 'linkReference':
    case 'strong':
    case 'text':
      return (
        <MarkdownText
          key={key}
          selectable={text.selectable}
          style={[text.style, markdownProseTextStyle(ctx.chatBidi, [node])]}
        >
          {renderInline([node], ctx)}
        </MarkdownText>
      )
    case 'definition':
    case 'listItem':
    case 'tableCell':
    case 'tableRow':
    case 'yaml':
      return null
  }
}

/** Block content as views; `text` is how paragraphs draw in the container holding them. */
export function renderBlocks(
  nodes: readonly RootContent[],
  ctx: MarkdownBlockContext,
  text: ParagraphText,
  depth = 0
): ReactNode[] {
  return nodes.map((node, index) =>
    depth === 0
      ? drawnBlock(node, ctx, text, () => renderBlock(node, index, ctx, text, 0))
      : renderBlock(node, index, ctx, text, depth)
  )
}
