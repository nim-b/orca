import bidiFactory from 'bidi-js'

export type BidiDirection = 'ltr' | 'rtl'

export const bidi = bidiFactory()
export const BIDI_TEXT = /[֐-ࣿ‎‏‪-‮⁦-⁩יִ-﷿ﹰ-﻿\u{10800}-\u{10fff}\u{1e800}-\u{1eeff}]/u
export const GUTTER_PREFIX = /^ *(?:[│┃▏] +)?/
export const PROSE_PREFIX =
  /^ *(?:[│┃▏] +(?:[A-Za-z][\w-]{0,15}:? +){0,3}|[A-Za-z][\w-]{0,31}: +|[-*] +\[[ xX]\] +)?/
export const TABLE_BORDER = /^[│┃║]$/
export const BOX_DRAWING = /^[\u2500-\u257f]$/
// Verticals, corners and junctions; a row of horizontals alone is a divider, not a frame.
export const BOX_FRAME = /^[│┃┆┇┊┋║╎╏┌-╋╒-╰]$/
const TRAILING: Record<string, true | undefined> = {
  WS: true,
  S: true,
  B: true,
  BN: true,
  LRI: true,
  RLI: true,
  FSI: true,
  PDI: true
}

export function isRtl(text: string): boolean {
  return bidi.getEmbeddingLevels(text).paragraphs[0]?.level === 1
}

/** Where an English rendering starts after RTL prose and " / ", or text.length when there is none. */
export function translationStart(text: string): number {
  const start = text.lastIndexOf(' / ') + 3
  const tail = text.slice(start)
  return start > 2 && /[A-Za-z]/.test(tail) && !BIDI_TEXT.test(tail) ? start : text.length
}

/**
 * Prose is right-to-left when it starts with RTL text or holds more RTL than Latin letters, so a
 * leading Latin name cannot turn a Persian sentence around. A trailing translation is not counted.
 */
export function isRtlProse(text: string): boolean {
  const prose = text.slice(0, translationStart(text))
  if (!BIDI_TEXT.test(prose)) {
    return false
  }
  if (isRtl(prose)) {
    return true
  }
  let balance = 0
  for (const character of prose) {
    const type = bidi.getBidiCharTypeName(character)
    balance += type === 'R' || type === 'AL' ? 1 : type === 'L' ? -1 : 0
  }
  return balance > 0
}

/** Resolve text[start, end) as an isolated paragraph, including the L1 reset at its end. */
export function resolveLevels(
  text: string,
  start: number,
  end: number,
  direction: BidiDirection | undefined,
  levels: Uint8Array
): number {
  const embedding = bidi.getEmbeddingLevels(text.slice(start, end), direction)
  levels.set(embedding.levels, start)
  const level = embedding.paragraphs[0]?.level ?? 0
  resetTrailing(text, start, end, level, levels)
  return level
}

// bidi-js 1.1.0's line-reset indexing is absolute; apply L1 ourselves for wrapped rows.
export function resetTrailing(
  text: string,
  start: number,
  end: number,
  level: number,
  levels: Uint8Array
): void {
  for (let index = end - 1; index >= start; index--) {
    if (!TRAILING[bidi.getBidiCharTypeName(text[index])]) {
      break
    }
    levels[index] = level
  }
}
