import { Link } from 'react-router'
import { useT } from '../../i18n/i18nContext'
import { useCookieChoice, type CookieChoice } from '../cookies/useCookieNotice'
import { Segmented, SettingRow, SettingsSection } from './SettingsControls'
import { useSaveFeedback } from './useSaveFeedback'

const ALWAYS_ON = [
  { id: 'necessary', title: 'cookies.necessaryTitle', text: 'cookies.necessaryText' },
  { id: 'security', title: 'cookies.securityTitle', text: 'cookies.securityText' },
] as const

/** The cookie choice of this device, the same one the notice bar records. */
export function CookieSettings() {
  const { t } = useT()
  const feedback = useSaveFeedback()
  const { choice, choose } = useCookieChoice()

  return (
    <SettingsSection id="cookies" title={t('cookies.settingsTitle')} description={t('cookies.settingsIntro')}>
      {ALWAYS_ON.map((row) => (
        <SettingRow key={row.id} id={`settings-cookies-${row.id}`} label={t(row.title)} description={t(row.text)}>
          <span>{t('cookies.alwaysOn')}</span>
        </SettingRow>
      ))}
      <SettingRow id="settings-cookies-analytics" label={t('cookies.analyticsTitle')} description={t('cookies.analyticsText')}>
        <span>{t('cookies.notUsed')}</span>
      </SettingRow>
      <SettingRow
        id="settings-cookies-choice"
        label={t('cookies.choiceLabel')}
        description={<Link to="/cookie-policy">{t('cookies.policyLink')}</Link>}
      >
        <Segmented<CookieChoice>
          labelledBy="settings-cookies-choice-label"
          describedBy="settings-cookies-choice-desc"
          options={[
            { value: 'rejected', label: t('cookies.reject') },
            { value: 'accepted', label: t('cookies.accept') },
          ]}
          value={choice ?? undefined}
          onChange={(next) => {
            choose(next)
            feedback.saved()
          }}
        />
      </SettingRow>
    </SettingsSection>
  )
}
