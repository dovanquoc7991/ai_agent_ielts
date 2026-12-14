import { useState } from 'react'
import { Switch } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { useDesktopToggle } from '../notifications/useDesktopToggle'
import { readMutedReminders, REMINDER_TRIGGERS, writeMutedReminders } from '../notifications/reminderPrefs'
import { readRewardPopups, writeRewardPopups } from '../quests/rewardPrefs'
import { SettingRow, SettingsSection, ToggleGroup } from './SettingsControls'
import { useSaveFeedback } from './useSaveFeedback'

/**
 * Notifications of this browser: desktop notifications with the permission state (the switch is the bell panel's),
 * which reminders raise one, and whether rewards pop up.
 */
export function NotificationSettings() {
  const { t } = useT()
  const { permission, on, blocked, toggle } = useDesktopToggle()
  const feedback = useSaveFeedback()
  const [muted, setMuted] = useState(readMutedReminders)
  const [popups, setPopups] = useState(readRewardPopups)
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
      <SettingRow id="settings-reminders" label={t('settings.notifications.reminders')} description={t('settings.notifications.remindersHint')}>
        <ToggleGroup
          labelledBy="settings-reminders-label"
          describedBy="settings-reminders-desc"
          options={REMINDER_TRIGGERS.map((trigger) => ({ value: trigger, label: t(`settings.notifications.trigger.${trigger}`) }))}
          values={REMINDER_TRIGGERS.filter((trigger) => !muted.includes(trigger))}
          onChange={(wanted) => {
            const next = REMINDER_TRIGGERS.filter((trigger) => !wanted.includes(trigger))
            setMuted(next)
            if (writeMutedReminders(next)) feedback.saved()
          }}
        />
      </SettingRow>
      <SettingRow id="settings-reward-popups" label={t('settings.notifications.rewards')} description={t('settings.notifications.rewardsHint')}>
        <Switch
          label={t('settings.notifications.rewards')}
          checked={popups}
          onChange={(next) => {
            setPopups(next)
            if (writeRewardPopups(next)) feedback.saved()
          }}
        />
      </SettingRow>
    </SettingsSection>
  )
}
