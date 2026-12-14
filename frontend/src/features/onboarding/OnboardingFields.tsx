import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Controller, type UseFormReturn } from 'react-hook-form'
import { Upload } from 'lucide-react'
import type { AvatarEmoji } from '../../api'
import { Avatar } from '../../components/ui/Avatar'
import { AVATAR_PRESET_ASSETS, isAvatarPreset } from '../../components/ui/avatarAssets'
import { Checkbox, RadioGroup, TextField } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { dateBounds, nextDay } from './dates'
import { AVATAR_PRESETS, BANDS, CURRENT_LEVELS, GENDERS, STUDY_PURPOSES } from './options'
import { fieldIds, requiredFields, type OnboardingValues } from './schema'

/**
 * Field groups of the onboarding wizard (one group per step); the profile Edit view reuses AvatarField.
 * All pickers are native radios (RadioGroup choice variants).
 */
interface FieldsProps {
  form: UseFormReturn<OnboardingValues>
  /** Id prefix: keeps two forms on one page apart. */
  idPrefix: string
  disabled?: boolean
  /** Which survey fields are required (default: all, as in the survey). */
  required?: ReturnType<typeof requiredFields>
  imageUrl?: string | null
  legacyEmoji?: AvatarEmoji | null
}

const ALL_REQUIRED = requiredFields()

/** `withNickname`: the "What should we call you?" question (wizard step 1). */
export function AboutFields({
  form,
  idPrefix,
  disabled,
  required = ALL_REQUIRED,
  withNickname = true,
  withDemographics = true,
}: FieldsProps & { withNickname?: boolean; withDemographics?: boolean }) {
  const { t } = useT()
  const ids = fieldIds(idPrefix)
  const { errors } = form.formState
  const { dobMax, dobAfter } = dateBounds()
  return (
    <>
      {withNickname && (
        <TextField
          label={t('onboarding.fields.name')}
          id={ids.nickname}
          required
          autoComplete="nickname"
          hint={t('onboarding.fields.nicknameHint')}
          readOnly={disabled}
          error={errors.nickname?.message}
          {...form.register('nickname')}
        />
      )}
      {withDemographics && (
        <>
          <TextField
            label={t('onboarding.fields.dateOfBirth')}
            id={ids.date_of_birth}
            type="date"
            required={required.date_of_birth}
            autoComplete="bday"
            min={nextDay(dobAfter)}
            max={dobMax}
            readOnly={disabled}
            error={errors.date_of_birth?.message}
            {...form.register('date_of_birth')}
          />
          <Controller
            control={form.control}
            name="gender"
            render={({ field }) => (
              <RadioGroup
                id={ids.gender}
                variant="pills"
                legend={t('onboarding.fields.gender')}
                name={`${idPrefix}-gender`}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                disabled={disabled}
                options={GENDERS.map((g) => ({ value: g, label: t(`onboarding.gender.${g}`) }))}
              />
            )}
          />
        </>
      )}
    </>
  )
}

export function AvatarField({
  form,
  idPrefix,
  disabled,
  required = ALL_REQUIRED,
  imageUrl,
  legacyEmoji,
  afterUpload,
}: FieldsProps & {
  /** A control under the upload button, such as the profile's aura switch. */
  afterUpload?: ReactNode
}) {
  const { t } = useT()
  const ids = fieldIds(idPrefix)
  const chosen = form.watch('avatar_id')
  const image = form.watch('avatar_image')
  const name = form.watch('nickname')
  const fileInput = useRef<HTMLInputElement>(null)
  const imagePreview = useObjectUrl(image)
  return (
    <div className="onb-avatar">
      <div className="onb-avatar-preview">
        <Avatar
          name={name}
          emoji={chosen === 'legacy' ? legacyEmoji : null}
          avatarId={isAvatarPreset(chosen) ? chosen : null}
          imageUrl={chosen === 'uploaded' ? imagePreview ?? imageUrl : null}
          size={64}
        />
        <span className="onb-avatar-preview__name">{name.trim() || t('onboarding.fields.avatarPreview')}</span>
      </div>
      <Controller
        control={form.control}
        name="avatar_id"
        render={({ field, fieldState }) => (
          <RadioGroup
            id={ids.avatar_id}
            variant="tiles"
            required={required.avatar_id}
            legend={t('onboarding.fields.avatar')}
            name={`${idPrefix}-avatar`}
            value={field.value}
            onChange={(value) => {
              field.onChange(value)
              if (value !== 'uploaded') form.setValue('avatar_image', null, { shouldDirty: true })
              else if (!imageUrl && !form.getValues('avatar_image')) fileInput.current?.click()
            }}
            onBlur={field.onBlur}
            disabled={disabled}
            error={fieldState.error?.message}
            options={AVATAR_PRESETS.map((preset, i) => ({
              value: preset,
              label: t('onboarding.portrait', { number: i + 1 }),
              icon: <img src={AVATAR_PRESET_ASSETS[preset]} alt="" width={40} height={40} />,
            }))}
          />
        )}
      />
      <div className="onb-avatar-upload">
        <input
          ref={fileInput}
          id={`${idPrefix}-avatar-file`}
          type="file"
          accept="image/png,image/jpeg"
          className="visually-hidden"
          aria-label={t('onboarding.fields.uploadPhoto')}
          disabled={disabled}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const file = event.target.files?.[0]
            if (!file) return // a cancelled picker keeps the current choice
            // The file first: 'uploaded' is only valid once there is an image to go with it.
            form.setValue('avatar_image', file, { shouldDirty: true, shouldValidate: true })
            form.setValue('avatar_id', 'uploaded', { shouldDirty: true, shouldValidate: true })
          }}
        />
        <button
          id={ids.avatar_image}
          type="button"
          className="onb-avatar-upload__button"
          aria-pressed={chosen === 'uploaded'}
          aria-describedby={`${idPrefix}-avatar-shared`}
          disabled={disabled}
          onClick={() => fileInput.current?.click()}
        >
          <Upload size={18} aria-hidden="true" />
          {image || imageUrl ? t('onboarding.fields.changePhoto') : t('onboarding.fields.uploadPhoto')}
        </button>
        {(image || imageUrl) && (
          <span className="onb-avatar-upload__filename">
            {image?.name ?? t('onboarding.fields.currentPhoto')}
          </span>
        )}
        {form.formState.errors.avatar_image?.message && (
          <p className="field__error" role="alert">{form.formState.errors.avatar_image.message}</p>
        )}
        <p id={`${idPrefix}-avatar-shared`} className="onb-avatar-upload__note">
          {t('onboarding.fields.avatarShared')}
        </p>
      </div>
      {afterUpload}
    </div>
  )
}

function useObjectUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== 'function') {
      setUrl(null)
      return
    }
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])
  return url
}

export function PurposeField({ form, idPrefix, disabled, required = ALL_REQUIRED }: FieldsProps) {
  const { t } = useT()
  const ids = fieldIds(idPrefix)
  return (
    <Controller
      control={form.control}
      name="study_purpose"
      render={({ field, fieldState }) => (
        <RadioGroup
          id={ids.study_purpose}
          variant="cards"
          required={required.study_purpose}
          legend={t('onboarding.fields.purpose')}
          name={`${idPrefix}-purpose`}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          disabled={disabled}
          error={fieldState.error?.message}
          options={STUDY_PURPOSES.map((p) => ({ value: p, label: t(`onboarding.purposes.${p}`) }))}
        />
      )}
    />
  )
}

export function LevelField({ form, idPrefix, disabled, required = ALL_REQUIRED }: FieldsProps) {
  const { t } = useT()
  const ids = fieldIds(idPrefix)
  return (
    <Controller
      control={form.control}
      name="current_level"
      render={({ field, fieldState }) => (
        <RadioGroup
          id={ids.current_level}
          variant="cards"
          required={required.current_level}
          legend={t('onboarding.fields.level')}
          name={`${idPrefix}-level`}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          disabled={disabled}
          error={fieldState.error?.message}
          options={CURRENT_LEVELS.map((l) => ({ value: l, label: t(`onboarding.levels.${l}`) }))}
        />
      )}
    />
  )
}

export function GoalFields(props: FieldsProps) {
  return (
    <>
      <PurposeField {...props} />
      <LevelField {...props} />
    </>
  )
}

export function TargetFields({ form, idPrefix, disabled, required = ALL_REQUIRED }: FieldsProps) {
  const { t } = useT()
  const ids = fieldIds(idPrefix)
  const { errors } = form.formState
  const notBooked = form.watch('no_exam_date')
  const { examMin, examMax } = dateBounds()
  return (
    <>
      <Controller
        control={form.control}
        name="target_band"
        render={({ field, fieldState }) => (
          <RadioGroup
            id={ids.target_band}
            variant="chips"
            required={required.target_band}
            legend={t('onboarding.fields.targetBand')}
            name={`${idPrefix}-band`}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            disabled={disabled}
            error={fieldState.error?.message}
            options={BANDS.map((b) => ({ value: b, label: b }))}
          />
        )}
      />
      <TextField
        label={t('onboarding.fields.examDate')}
        id={ids.exam_date}
        type="date"
        min={examMin}
        max={examMax}
        disabled={notBooked}
        readOnly={disabled}
        error={notBooked ? undefined : errors.exam_date?.message}
        {...form.register('exam_date')}
      />
      <Checkbox
        id={ids.no_exam_date}
        label={t('onboarding.fields.notBooked')}
        disabled={disabled}
        {...form.register('no_exam_date', {
          onChange: (e: { target: { checked: boolean } }) => {
            if (e.target.checked) {
              form.setValue('exam_date', '', { shouldDirty: true })
              form.clearErrors('exam_date')
            }
          },
        })}
      />
    </>
  )
}
