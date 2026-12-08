import { useT } from '../../i18n/i18nContext'
import { LOCALES, type Locale } from '../../i18n/types'
import { useTheme, type ThemeMode } from '../../theme/themeContext'
import { Segmented, SettingRow, SettingsSection } from './SettingsControls'
import { useSaveFeedback } from './useSaveFeedback'

const THEMES: readonly ThemeMode[] = ['light', 'dark', 'system']

/** Theme (this device only) and language (LocaleSync saves an explicit choice to the account). */
export function AppearanceSettings() {
  const { t, locale, setLocale } = useT()
  const { mode, setMode } = useTheme()
  const feedback = useSaveFeedback()
  return (
    <SettingsSection id="appearance" title={t('settings.appearance.title')} description={t('settings.appearance.description')}>
      <SettingRow id="settings-theme" label={t('settings.appearance.theme')} description={t('settings.appearance.themeHint')}>
        <Segmented
          labelledBy="settings-theme-label"
          describedBy="settings-theme-desc"
          options={THEMES.map((m) => ({ value: m, label: t(`theme.${m}`) }))}
          value={mode}
          onChange={(m) => {
            setMode(m)
            feedback.saved()
          }}
        />
      </SettingRow>
      <SettingRow id="settings-language" label={t('settings.appearance.language')} description={t('settings.appearance.languageHint')}>
        <Segmented<Locale>
          labelledBy="settings-language-label"
          describedBy="settings-language-desc"
          options={LOCALES.map((l) => ({ value: l, label: t(`language.endonym.${l}`) }))}
          value={locale}
          // No toast: the whole page switching language is the confirmation (a toast would still be in the old one).
          onChange={setLocale}
        />
      </SettingRow>
    </SettingsSection>
  )
}
