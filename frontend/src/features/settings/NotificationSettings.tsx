import { Switch } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { useDesktopToggle } from '../notifications/useDesktopToggle'
import { SettingRow, SettingsSection } from './SettingsControls'

/** Desktop notifications of this browser, with the browser's permission state; the switch is the bell panel's. */
export function NotificationSettings() {
  const { t } = useT()
  const { permission, on, blocked, toggle } = useDesktopToggle()
  return (
    <SettingsSection id="notifications" title={t('settings.notifications.title')} description={t('settings.notifications.description')}>
      <SettingRow
        id="settings-desktop"
        label={t('settings.notifications.desktop')}
        description={
          <>
            <p>{t('settings.notifications.desktopHint')}</p>
            <p className="settings-row__note">{t(`settings.notifications.permission.${permission}`)}</p>
          </>
        }
      >
        <Switch label={t('settings.notifications.desktop')} checked={on} disabled={blocked || permission === 'unsupported'} onChange={() => void toggle()} />
      </SettingRow>
    </SettingsSection>
  )
}
