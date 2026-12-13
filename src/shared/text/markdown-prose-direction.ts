import {
  ANY_LETTER_PATTERN,
  DIRECTION_SAMPLE_CHARS,
  firstStrongTextDirection,
  RTL_LETTER_PATTERN,
  type TextDirection
} from './first-strong-text-direction'

const ARABIC_SCRIPT_PATTERN = /\p{Script=Arabic}/u
const LATIN_SCRIPT_PATTERN = /\p{Script=Latin}/u
const RTL_LETTERS_PATTERN = new RegExp(RTL_LETTER_PATTERN.source, 'g')
const LETTERS_PATTERN = /\p{L}/gu
const URL_OR_PATH_PATTERN = /^(?:https?:\/\/|file:\/\/|\/|\.\.?\/|[A-Za-z]:\\)/i

/** Detect natural paragraph direction from prose words, ignoring URLs/paths when RTL letters appear. */
export function detectMarkdownTextDirection(text: string): TextDirection | undefined {
  return detectProseDirection(text, false)
}

export function detectChatProseDirection(text: string): TextDirection | undefined {
  const sample = text.slice(0, DIRECTION_SAMPLE_CHARS)
  if (!/[\u2066-\u2069]/u.test(sample)) {
    return detectProseDirection(sample, true)
  }
  const prose: string[] = []
  let depth = 0
  for (const char of sample) {
    if (char === '\u2066' || char === '\u2067' || char === '\u2068') {
      if (depth++ === 0) {
        prose.push(' ')
      }
    } else if (char === '\u2069' && depth > 0) {
      depth--
    } else if (depth === 0) {
      prose.push(char)
    }
  }
  return detectProseDirection(prose.join(''), true)
}

/** The direction of a line that turns away from its paragraph's. As in the terminal, a line of a
 *  right-to-left paragraph turns only when it holds no RTL text. */
export function chatLineTurnDirection(
  text: string,
  base: TextDirection | undefined
): TextDirection | undefined {
  const dir = detectChatProseDirection(text)
  return dir !== undefined && dir !== base && !(dir === 'ltr' && RTL_LETTER_PATTERN.test(text))
    ? dir
    : undefined
}

function ltrIfLetter(text: string): 'ltr' | undefined {
  return ANY_LETTER_PATTERN.test(text) ? 'ltr' : undefined
}

function detectProseDirection(text: string, chatProse: boolean): TextDirection | undefined {
  if (!RTL_LETTER_PATTERN.test(text)) {
    return ltrIfLetter(text)
  }
  let rtlTokens = 0
  let ltrTokens = 0
  let firstStrong: TextDirection | undefined
  let arabicTokens = 0
  let leadTokens = 0
  let longLead = false
  let rtlLetters = 0
  let letters = 0
  for (const token of text.split(/\s+/)) {
    if (!token) {
      continue
    }
    const technical = URL_OR_PATH_PATTERN.test(token) || token.includes('/') || token.includes('\\')
    if (technical && (chatProse || !RTL_LETTER_PATTERN.test(token))) {
      continue
    }
    const tokenDir = firstStrongTextDirection(token)
    if (chatProse) {
      rtlLetters += token.match(RTL_LETTERS_PATTERN)?.length ?? 0
      letters += token.match(LETTERS_PATTERN)?.length ?? 0
    }
    if (tokenDir === 'rtl') {
      if (chatProse && firstStrong === undefined) {
        return 'rtl'
      }
      rtlTokens += 1
      if (chatProse && ARABIC_SCRIPT_PATTERN.test(token)) {
        arabicTokens += 1
      }
      firstStrong ??= 'rtl'
    } else if (tokenDir === 'ltr') {
      if (chatProse && rtlTokens === 0 && (++leadTokens > 3 || !LATIN_SCRIPT_PATTERN.test(token))) {
        longLead = true
      }
      ltrTokens += 1
      firstStrong ??= 'ltr'
    }
  }
  if (chatProse) {
    // Promote a Latin lead-in when sustained Arabic-script prose follows it, or, as in the
    // terminal, when the text holds more RTL letters than others.
    if (
      (!longLead && arabicTokens >= 4 && arabicTokens >= 2 * ltrTokens) ||
      rtlLetters > letters - rtlLetters
    ) {
      return 'rtl'
    }
    return firstStrong ?? ltrIfLetter(text)
  }
  if (rtlTokens > ltrTokens) {
    return 'rtl'
  }
  if (ltrTokens > rtlTokens) {
    return 'ltr'
  }
  return firstStrong
}
