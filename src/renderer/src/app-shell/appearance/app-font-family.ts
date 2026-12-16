import {
  DEFAULT_APP_FONT_FAMILY,
  resolveAppPersianFontFamily
} from '../../../../shared/app-lifecycle/appearance/app-font-family'
import { fontFamilyListBuilder } from '../../../../shared/styles/font-family-list'
import { arabicTerminalFontFamily } from '@/lib/terminal/appearance/terminal-font-family'

const APP_FONT_FALLBACKS = [
  DEFAULT_APP_FONT_FAMILY,
  '-apple-system',
  'BlinkMacSystemFont',
  'Segoe UI',
  'sans-serif'
] as const

const buildAppFontFamilyList = fontFamilyListBuilder(APP_FONT_FALLBACKS)

/** Puts the chosen Persian face first; its unicode-range leaves Latin to the rest of the stack. */
export function withAppPersianFont(stack: string, persianFontFamily: unknown): string {
  const persian = resolveAppPersianFontFamily(persianFontFamily)
  return persian ? `"${arabicTerminalFontFamily(persian)}", ${stack}` : stack
}

export function buildAppFontFamily(
  fontFamily: string | null | undefined,
  persianFontFamily?: unknown
): string {
  return withAppPersianFont(buildAppFontFamilyList(fontFamily), persianFontFamily)
}
