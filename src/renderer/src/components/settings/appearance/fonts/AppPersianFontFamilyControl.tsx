import type React from 'react'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import {
  APP_PERSIAN_FONT_FAMILIES,
  resolveAppPersianFontFamily
} from '../../../../../../shared/app-lifecycle/appearance/app-font-family'
import { useTranslate } from '@/i18n/use-translate'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'

const SYSTEM_DEFAULT = 'system'

type AppPersianFontFamilyControlProps = {
  value: unknown
  label: string
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function AppPersianFontFamilyControl({
  value,
  label,
  updateSettings
}: AppPersianFontFamilyControlProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <Select
      value={resolveAppPersianFontFamily(value) ?? SYSTEM_DEFAULT}
      // Why null: an undefined field is dropped in transit and would not clear the saved face.
      onValueChange={(next) =>
        updateSettings({ appPersianFontFamily: resolveAppPersianFontFamily(next) })
      }
    >
      <SelectTrigger size="sm" className="min-w-[160px] max-w-full" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="end">
        <SelectItem value={SYSTEM_DEFAULT}>
          {t(
            'auto.components.settings.appearance.search.persianFontSystemDefault',
            'System default'
          )}
        </SelectItem>
        {APP_PERSIAN_FONT_FAMILIES.map((family) => (
          <SelectItem key={family} value={family}>
            {family}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
