import { buildFontFamily } from '../../../../../shared/styles/monospace-font-family'

export const BUNDLED_ARABIC_TERMINAL_FONT_FAMILY = 'Orca Vazir Code Arabic'

export function buildDesktopTerminalFontFamily(fontFamily: string): string {
  // The bundled face's CSS unicode-range leaves Latin and ASCII in the selected stack.
  return `"${BUNDLED_ARABIC_TERMINAL_FONT_FAMILY}", ${buildFontFamily(fontFamily)}`
}
