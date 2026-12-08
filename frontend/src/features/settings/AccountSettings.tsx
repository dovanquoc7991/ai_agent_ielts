import { useId, useMemo, useState, type FormEvent } from 'react'
import { updateMe } from '../../api'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { PasswordCard } from '../account/profile/PasswordCard'
import { useAuth } from '../auth/authContext'
import { createProfileSchema } from '../auth/schemas'
import { useThrottle } from '../auth/throttle'
import { SettingRow, SettingsSection } from './SettingsControls'
import { useSaveFeedback } from './useSaveFeedback'
import '../account/account.css'

/** The password form reports unsaved changes for the profile's leave guard; this page has none. */
const ignoreDirty = () => {}

/**
 * Account basics: the email (read-only: support changes it), the phone (edited in place with the profile's rule, saved
 * with PATCH /me only on Save) and the password (the profile's password form, expanded in place). Sessions, connected
 * accounts and deletion stay on the Profile page.
 */
export function AccountSettings() {
  const { t } = useT()
  const { user } = useAuth()
  const [passwordOpen, setPasswordOpen] = useState(false)
  const panelId = useId()
  if (!user) return null
  return (
    <SettingsSection id="account" title={t('settings.account.title')} description={t('settings.account.description')}>
      <SettingRow id="settings-email" label={t('profile.account.email')} description={t('profile.account.emailHint')}>
        <span className="settings-row__value">{user.email}</span>
      </SettingRow>
      <PhoneRow />
      <SettingRow id="settings-password" label={t('profile.account.password')} description={t('profile.account.passwordHint')}>
        <Button variant="secondary" size="sm" aria-expanded={passwordOpen} aria-controls={panelId} onClick={() => setPasswordOpen((v) => !v)}>
          {t('profile.account.changePassword')}
        </Button>
      </SettingRow>
      {/* Kept mounted while closed, so typed values survive collapsing (as in the profile). */}
      <div id={panelId} className="settings-row__panel" hidden={!passwordOpen}>
        <PasswordCard headingLevel={3} onDirtyChange={ignoreDirty} />
      </div>
    </SettingsSection>
  )
}

function PhoneRow() {
  const { t } = useT()
  const { user, setUser } = useAuth()
  const throttle = useThrottle('profile')
  const feedback = useSaveFeedback({ phone: 'validation.phoneFormat' }, throttle)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const phoneRule = useMemo(() => createProfileSchema(t).shape.phone, [t])
  if (!user) return null

  // Focus follows the swap: into the field when editing starts, back to the edit button when it ends.
  const focusLater = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus())
  const open = () => {
    setValue(user.phone ?? '')
    setError(null)
    setEditing(true)
    focusLater('settings-phone-input')
  }
  const close = () => {
    setEditing(false)
    focusLater('settings-phone-edit')
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving || throttle.locked) return
    const parsed = phoneRule.safeParse(value)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('validation.phoneFormat'))
      return
    }
    setError(null)
    setSaving(true)
    try {
      const res = await updateMe({ phone: parsed.data === '' ? null : parsed.data })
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
          id="settings-phone-input"
          label={t('profile.account.phone')}
          type="tel"
          autoComplete="tel"
          inputMode="tel"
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
    <SettingRow id="settings-phone" label={t('profile.account.phone')} description={user.phone ?? t('profile.account.noPhone')}>
      <Button id="settings-phone-edit" variant="secondary" size="sm" onClick={open}>
        {t('profile.account.editPhone')}
      </Button>
    </SettingRow>
  )
}
