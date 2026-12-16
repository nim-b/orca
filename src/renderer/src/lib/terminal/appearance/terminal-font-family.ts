import { buildFontFamily } from '../../../../../shared/styles/monospace-font-family'
import {
  BUNDLED_TERMINAL_FONT_FAMILIES,
  resolveTerminalPersianFontFamily
} from '../../../../../shared/terminal/appearance/terminal-fonts'

// Must match the unicode-range @font-face names in main.css.
export function arabicTerminalFontFamily(family: string): string {
  return `Orca ${family} Arabic`
}

export const BUNDLED_ARABIC_TERMINAL_FONT_FAMILIES =
  BUNDLED_TERMINAL_FONT_FAMILIES.map(arabicTerminalFontFamily)

export function buildDesktopTerminalFontFamily(
  fontFamily: string,
  persianFontFamily?: unknown
): string {
  const arabic = arabicTerminalFontFamily(resolveTerminalPersianFontFamily(persianFontFamily))
  // The bundled face's CSS unicode-range leaves Latin and ASCII in the selected stack.
  return `"${arabic}", ${buildFontFamily(fontFamily)}`
}
