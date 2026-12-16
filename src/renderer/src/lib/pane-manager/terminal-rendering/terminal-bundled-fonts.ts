import { BUNDLED_SYMBOLS_FONT_FAMILY } from '../../../../../shared/styles/monospace-font-family'
import { BUNDLED_TERMINAL_FONT_FAMILIES } from '../../../../../shared/terminal/appearance/terminal-fonts'
import { BUNDLED_ARABIC_TERMINAL_FONT_FAMILIES } from '@/lib/terminal/appearance/terminal-font-family'
import { resetAndRefreshAllTerminalWebglAtlases } from '../pane-manager-registry'

let watching = false

const bundledFamilies = new Set<string>([
  BUNDLED_SYMBOLS_FONT_FAMILY,
  ...BUNDLED_ARABIC_TERMINAL_FONT_FAMILIES,
  ...BUNDLED_TERMINAL_FONT_FAMILIES
])

/** WebGL can cache fallback glyphs while Chromium loads a bundled face. */
export function watchBundledTerminalFontLoads(): void {
  if (watching || typeof document === 'undefined' || !document.fonts) {
    return
  }
  watching = true
  const fonts = document.fonts
  const onLoadingDone = (event: FontFaceSetLoadEvent): void => {
    if (!event.fontfaces.some((face) => bundledFamilies.has(face.family.replace(/["']/g, '')))) {
      return
    }
    resetAndRefreshAllTerminalWebglAtlases('bundled-terminal-font-loaded', { includeHidden: true })
  }
  fonts.addEventListener('loadingdone', onLoadingDone)
}
