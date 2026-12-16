import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import type { SettingsSearchEntry } from '../search/settings-search'

export function getAppPersianFontEntry(): SettingsSearchEntry {
  return {
    title: translate(
      'auto.components.settings.appearance.search.persianFontFamily',
      'Persian font'
    ),
    description: translate(
      'auto.components.settings.appearance.search.persianFontFamilyDescription',
      'Used for Persian and other Arabic-script text in the Orca interface.'
    ),
    keywords: [
      ...translateSearchKeyword('auto.components.settings.appearance.search.24094af355', 'font'),
      ...translateSearchKeyword(
        'auto.components.settings.appearance.search.8b36fb3f64',
        'typography'
      ),
      ...translateSearchKeyword(
        'auto.components.settings.appearance.search.5095258df2',
        'interface'
      )
    ]
  }
}
