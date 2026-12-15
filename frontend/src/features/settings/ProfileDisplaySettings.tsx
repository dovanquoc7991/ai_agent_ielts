import { useState, type FormEvent } from 'react'
import { updateMe } from '../../api'
import { Button } from '../../components/ui/Button'
import { Switch, TextField } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from '../auth/authContext'
import { useThrottle } from '../auth/throttle'
import { useGamificationSettings, useHasLevel, useLevel, useTitleOptions } from '../quests/hooks'
import type { RewardChoice } from '../quests/RewardFields'
import { SettingRow, SettingsSection } from './SettingsControls'
import { useSaveFeedback } from './useSaveFeedback'

/** The select keeps the empty value for its own placeholder. */
const NO_TITLE = 'none'
/** PATCH /me: optional, at most 60 characters. */
const NICKNAME_MAX = 60

/** How others see the learner (boards and avatar): nickname, level aura and worn title. */
export function ProfileDisplaySettings() {
  const { t } = useT()
  const { user } = useAuth()
  const hasLevel = useHasLevel()
  if (!user) return null
  return (
    <SettingsSection id="display" title={t('settings.display.title')} description={t('settings.display.description')}>
      <NicknameRow />
      {hasLevel && <RewardRows />}
    </SettingsSection>
  )
}

function RewardRows() {
  const { t } = useT()
  const feedback = useSaveFeedback()
  const level = useLevel().data
  const titles = useTitleOptions()
  const save = useGamificationSettings()
  const change = (choice: Partial<RewardChoice>) => save.mutate(choice, { onSuccess: feedback.saved, onError: feedback.failed })
  const disabled = !level || save.isPending
  return (
    <>
      <SettingRow id="settings-aura" label={t('quests.showAura')} description={t('settings.display.auraHint')}>
        <Switch label={t('quests.showAura')} checked={level?.show_aura ?? false} disabled={disabled} onChange={(show_aura) => change({ show_aura })} />
      </SettingRow>
      <SettingRow id="settings-title" label={t('quests.titles')} description={titles.length === 0 ? t('quests.noMedals') : t('settings.display.titleHint')}>
        <span className="settings-select-wrap">
          <select
            className="field__input field__select settings-select settings-select--title"
            aria-labelledby="settings-title-label"
            aria-describedby="settings-title-desc"
            value={level?.title_key ?? NO_TITLE}
            disabled={disabled || titles.length === 0}
            onChange={(e) => change({ title_key: e.target.value === NO_TITLE ? null : e.target.value })}
          >
            <option value={NO_TITLE}>{t('quests.noTitle')}</option>
            {titles.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="field__chevron" aria-hidden="true" />
        </span>
      </SettingRow>
    </>
  )
}

function NicknameRow() {
  const { t } = useT()
  const { user, setUser } = useAuth()
  const throttle = useThrottle('profile')
  const feedback = useSaveFeedback({}, throttle)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  if (!user) return null

  // Focus follows the swap: into the field when editing starts, back to the edit button when it ends.
  const focusLater = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus())
  const open = () => {
    setValue(user.nickname ?? '')
    setError(null)
    setEditing(true)
    focusLater('settings-nickname-input')
  }
  const close = () => {
    setEditing(false)
    focusLater('settings-nickname-edit')
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving || throttle.locked) return
    const nickname = value.trim()
    if (nickname.length > NICKNAME_MAX) {
      setError(t('validation.maxChars', { max: NICKNAME_MAX }))
      return
    }
    setError(null)
    setSaving(true)
    try {
      const res = await updateMe({ nickname: nickname === '' ? null : nickname })
      setUser(res.data)
      feedback.saved()
      close()
    } catch (err) {
      feedback.failed(err)
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <form className="settings-row settings-row--form" noValidate onSubmit={(e) => void submit(e)}>
        <TextField
          id="settings-nickname-input"
          label={t('profile.fields.nickname')}
          autoComplete="nickname"
          hint={t('profile.fields.nicknameHint')}
          value={value}
          error={error ?? undefined}
          readOnly={saving}
          onChange={(e) => setValue(e.target.value)}
        />
        <div className="settings-row__actions">
          <Button variant="ghost" size="sm" disabled={saving} onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" size="sm" loading={saving}>
            {t('settings.account.save')}
          </Button>
        </div>
      </form>
    )
  }
  return (
    <SettingRow id="settings-nickname" label={t('profile.fields.nickname')} description={user.nickname || t('settings.display.noNickname')}>
      <Button id="settings-nickname-edit" variant="secondary" size="sm" onClick={open}>
        {t('settings.display.editNickname')}
      </Button>
    </SettingRow>
  )
}
