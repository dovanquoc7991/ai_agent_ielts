import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { displayName, queryKeys, saveGamificationSettings, updateMe, type ProfilePayload } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { TextField } from '../../../components/ui/fields'
import { useToast } from '../../../components/ui/toastContext'
import { useT } from '../../../i18n/i18nContext'
import { useAuth } from '../../auth/authContext'
import { classifyFormError, type FormFailure } from '../../auth/formErrors'
import { FormFeedback } from '../../auth/FormFeedback'
import { createProfileSchema, zodResolver, type ProfileValues } from '../../auth/schemas'
import { useThrottle } from '../../auth/throttle'
import { useRevalidateOnLocale } from '../../auth/useRevalidateOnLocale'
import { AvatarField } from '../../onboarding/OnboardingFields'
import { useHasLevel, useLevel } from '../../quests/hooks'
import { AuraSwitch, TitleSelect, type RewardChoice } from '../../quests/RewardFields'
import {
  changedProfileFields,
  createOnboardingSchema,
  fieldIds,
  focusField,
  requiredFields,
  valuesFromUser,
  type OnboardingValues,
} from '../../onboarding/schema'
import type { EditField } from './useProfileState'
import '../../onboarding/onboarding.css'

const ID_PREFIX = 'pe'
const INFO_FIELDS = ['name', 'nickname', 'phone'] as const
const AVATAR_FIELDS = ['avatar_id', 'avatar_image'] as const

interface EditPersonalInfoProps {
  /** Field focused when the view opens. */
  focus: EditField
  onDirtyChange: (dirty: boolean) => void
  /** Cancel: the parent asks before discarding unsaved changes. */
  onCancel: () => void
  onSaved: () => void
}

/**
 * Edit view of the profile: avatar (presets or an uploaded photo, as in onboarding), full name,
 * nickname and phone, saved with one PATCH /me; the aura and title choices are saved with their own request. The avatar picker keeps its onboarding form state
 * (AvatarField is bound to it); its preview follows the name typed here.
 */
export function EditPersonalInfo({ focus, onDirtyChange, onCancel, onSaved }: EditPersonalInfoProps) {
  const { user, setUser } = useAuth()
  const { t } = useT()
  const toast = useToast()
  const throttle = useThrottle('profile')
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [saving, setSaving] = useState(false)

  const infoSchema = useMemo(() => createProfileSchema(t), [t])
  const form = useForm<ProfileValues>({
    resolver: zodResolver(infoSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { name: user?.name ?? '', nickname: user?.nickname ?? '', phone: user?.phone ?? '' },
  })
  useRevalidateOnLocale(form)

  // Saved survey values: unchanged ones are never sent, so only the avatar can differ.
  const [saved] = useState(() => valuesFromUser(user))
  const avatarSchema = useMemo(() => createOnboardingSchema(t, { initial: saved }), [t, saved])
  const avatarForm = useForm<OnboardingValues>({
    resolver: zodResolver(avatarSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    // The preview shows the name the user is called by.
    defaultValues: { ...saved, nickname: user ? displayName(user) : '' },
  })
  useRevalidateOnLocale(avatarForm)

  const client = useQueryClient()
  const hasLevel = useHasLevel()
  const level = useLevel().data
  const [choice, setChoice] = useState<Partial<RewardChoice>>({})
  const changedChoice = level
    ? Object.fromEntries(Object.entries(choice).filter(([key, value]) => value !== level[key as keyof RewardChoice]))
    : {}
  const choiceDirty = Object.keys(changedChoice).length > 0

  const profileDirty = form.formState.isDirty || avatarForm.formState.isDirty
  const dirty = profileDirty || choiceDirty
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])
  // Leaving the view (save, discard) drops the unsaved state.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])
  useEffect(() => form.setFocus(focus), [form, focus])

  /** The avatar preview shows the name the user will be called by. */
  const syncPreview = () => {
    const { name, nickname } = form.getValues()
    avatarForm.setValue('nickname', nickname.trim() || name.trim())
  }

  const onSubmit = async (values: ProfileValues) => {
    if (saving || throttle.locked) return
    if (!(await avatarForm.trigger([...AVATAR_FIELDS]))) {
      const ids = fieldIds(ID_PREFIX)
      focusField(avatarForm.getFieldState('avatar_image').error ? ids.avatar_image : ids.avatar_id)
      return
    }
    setFailure(null)
    setSaving(true)
    try {
      if (choiceDirty) {
        client.setQueryData(queryKeys.gamification.level, await saveGamificationSettings(changedChoice))
        void client.invalidateQueries({ queryKey: queryKeys.gamification.overview })
      }
      if (profileDirty) {
        const body: ProfilePayload = {
          ...changedProfileFields(avatarForm.getValues(), saved),
          name: values.name.trim(),
          nickname: values.nickname.trim() === '' ? null : values.nickname.trim(),
          phone: values.phone.trim() === '' ? null : values.phone.trim(),
        }
        const res = await updateMe(body)
        setUser(res.data)
      }
      toast.success(t('profile.saved'))
      onSaved()
    } catch (err) {
      const f = classifyFormError(err, { fields: [...INFO_FIELDS, ...AVATAR_FIELDS] })
      if (f.kind === 'throttled') throttle.lock(f.retryAfter)
      if (f.kind === 'fields') {
        for (const name of AVATAR_FIELDS) {
          if (f.fields[name]) avatarForm.setError(name, { type: 'server', message: f.fields[name] })
        }
        for (const name of INFO_FIELDS) {
          if (f.fields[name]) form.setError(name, { type: 'server', message: f.fields[name] })
        }
        const first = INFO_FIELDS.find((n) => f.fields[n])
        if (first) form.setFocus(first)
        else if (f.fields.avatar_image || f.fields.avatar_id) {
          const ids = fieldIds(ID_PREFIX)
          focusField(f.fields.avatar_image ? ids.avatar_image : ids.avatar_id)
        }
      }
      setFailure(f)
    } finally {
      setSaving(false)
    }
  }

  const { errors } = form.formState
  const rewards =
    hasLevel && level
      ? { value: { ...level, ...choice }, disabled: saving, onChange: (change: Partial<RewardChoice>) => setChoice((c) => ({ ...c, ...change })) }
      : null
  return (
    <form noValidate className="profile-edit" onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}>
      <FormFeedback failure={failure} throttle={throttle} />
      <AvatarField
        form={avatarForm}
        idPrefix={ID_PREFIX}
        disabled={saving}
        required={requiredFields(saved)}
        imageUrl={user?.avatar_image_url}
        legacyEmoji={user?.avatar_emoji}
        afterUpload={rewards && <AuraSwitch {...rewards} />}
      />
      <TextField
        label={t('profile.fields.fullName')}
        id={`${ID_PREFIX}-name`}
        required
        autoComplete="name"
        readOnly={saving}
        error={errors.name?.message}
        {...form.register('name', { onChange: syncPreview })}
      />
      <TextField
        label={t('profile.fields.nickname')}
        id={`${ID_PREFIX}-nickname`}
        autoComplete="nickname"
        hint={t('profile.fields.nicknameHint')}
        readOnly={saving}
        error={errors.nickname?.message}
        {...form.register('nickname', { onChange: syncPreview })}
      />
      <TextField
        label={t('profile.fields.phone')}
        id={`${ID_PREFIX}-phone`}
        type="tel"
        autoComplete="tel"
        inputMode="tel"
        hint={t('profile.fields.phoneHint')}
        readOnly={saving}
        error={errors.phone?.message}
        {...form.register('phone')}
      />
      {rewards && <TitleSelect {...rewards} />}
      <div className="profile-edit__actions">
        <Button variant="secondary" disabled={saving} onClick={onCancel}>
          {t('profile.cancel')}
        </Button>
        <Button type="submit" loading={saving} disabled={!dirty}>
          {t('profile.save')}
        </Button>
      </div>
    </form>
  )
}
