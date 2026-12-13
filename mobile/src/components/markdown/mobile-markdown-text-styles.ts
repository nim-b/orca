import { Platform, type TextStyle, type ViewStyle } from 'react-native'
import { markdownProseDirection, type MarkdownDirection } from './parsing/mobile-markdown-direction'

/** Lifts the 13pt base to 14pt body text for documents (file preview, PR bodies); headings scale with it. */
export const MOBILE_MARKDOWN_DOCUMENT_SCALE = 14 / 13

type MarkdownLayoutStyle = ViewStyle & Pick<TextStyle, 'writingDirection'>
export const markdownLayoutDirection: Record<MarkdownDirection, MarkdownLayoutStyle> =
  Platform.OS === 'web'
    ? { ltr: { writingDirection: 'ltr' }, rtl: { writingDirection: 'rtl' } }
    : { ltr: { direction: 'ltr' }, rtl: { direction: 'rtl' } }

// Keep React Native's layout direction LTR so its left and right alignments stay physical.
const textLayoutDirection = Platform.OS === 'web' ? null : markdownLayoutDirection.ltr
export const markdownLtrText: TextStyle = {
  ...textLayoutDirection,
  writingDirection: 'ltr',
  textAlign: 'left'
}
export const markdownRtlText: TextStyle = {
  ...textLayoutDirection,
  writingDirection: 'rtl',
  textAlign: 'right'
}

export function markdownProseTextStyle(
  enabled: boolean,
  content: Parameters<typeof markdownProseDirection>[0]
): TextStyle | null {
  if (!enabled) {
    return null
  }
  return markdownProseDirection(content) === 'rtl' ? markdownRtlText : markdownLtrText
}

// Native Text exposes paragraph direction only. Web spans can isolate without adding text characters.
type MarkdownInlineStyle = TextStyle & { unicodeBidi: 'isolate' }
export const markdownInlineIsolate: Record<MarkdownDirection, MarkdownInlineStyle> | null =
  Platform.OS === 'web'
    ? {
        ltr: { writingDirection: 'ltr', unicodeBidi: 'isolate' },
        rtl: { writingDirection: 'rtl', unicodeBidi: 'isolate' }
      }
    : null

/** A style's size and line height under the reader's zoom and line spacing; null at 1x, where the sheet holds. */
export function scaledMarkdownText(
  style: { fontSize: number; lineHeight: number },
  textScale: number,
  lineSpacing = 1
): { fontSize: number; lineHeight: number } | null {
  return textScale !== 1 || lineSpacing !== 1
    ? {
        fontSize: style.fontSize * textScale,
        lineHeight: style.lineHeight * textScale * lineSpacing
      }
    : null
}
