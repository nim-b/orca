export const DEFAULT_APP_FONT_FAMILY = 'Geist'

export const APP_PERSIAN_FONT_FAMILIES = [
  'Vazirmatn',
  'Vazirmatn Soft',
  'Arad',
  'Vazir Code'
] as const

export type AppPersianFontFamily = (typeof APP_PERSIAN_FONT_FAMILIES)[number]

export type AppPersianFontSettings = {
  /** Bundled face for Arabic-script interface text; null or unset leaves it to the IDE font and system. */
  appPersianFontFamily?: AppPersianFontFamily | null
}

export function resolveAppPersianFontFamily(value: unknown): AppPersianFontFamily | null {
  return APP_PERSIAN_FONT_FAMILIES.find((family) => family === value) ?? null
}
