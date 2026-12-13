import {
  GUTTER_PREFIX,
  PROSE_PREFIX,
  bidi,
  isRtlProse,
  resetTrailing,
  translationStart,
  type BidiDirection
} from './terminal-bidi-engine'
import type { BidiCell } from './terminal-bidi-layout'

/**
 * Resolve text[start, end) across terminal wrap boundaries. Return whether to anchor the
 * body to the right edge and where it starts.
 */
export function resolveProse(
  text: string,
  start: number,
  end: number,
  lines: { start: number; end: number; cells: BidiCell[] }[],
  alignProse: boolean,
  inherited: BidiDirection | undefined,
  levels: Uint8Array
): { anchor: boolean; prefix: number } {
  const prose = text.slice(start, end)
  // Preserve a leading grid gap created by tabs or cursor addressing. For flowing
  // prose, also resolve the RTL body independently of any printed transcript gutter.
  const written = lines[0]?.cells.find(({ cell }) => cell.getChars())?.offset ?? start
  const gridPrefix = written - start
  const allowAlignment = alignProse && gridPrefix === 0
  const body = allowAlignment
    ? prose.replace(inherited ? GUTTER_PREFIX : PROSE_PREFIX, '')
    : prose.slice(gridPrefix)
  let prefix = prose.length - body.length
  const direction =
    allowAlignment && (body.startsWith('\u2067') || isRtlProse(body)) ? 'rtl' : inherited
  let embedding = bidi.getEmbeddingLevels(body, direction)
  if (prefix > gridPrefix && embedding.paragraphs[0]?.level !== 1) {
    prefix = gridPrefix
    embedding = bidi.getEmbeddingLevels(prose.slice(gridPrefix), inherited)
  }
  const anchor = allowAlignment && embedding.paragraphs[0]?.level === 1
  const bodyStart = start + prefix
  levels.set(embedding.levels, bodyStart)
  if (anchor) {
    // An English rendering after " / " reads as one left-to-right unit, punctuation included.
    levels.fill(2, bodyStart + translationStart(body), end)
  }
  for (const line of lines) {
    const lineStart = Math.max(line.start, bodyStart)
    const paragraphLevel =
      embedding.paragraphs.find(
        (p) => p.start <= lineStart - bodyStart && p.end >= lineStart - bodyStart
      )?.level ?? 0
    resetTrailing(text, lineStart, line.end, paragraphLevel, levels)
  }
  return { anchor, prefix: bodyStart }
}
