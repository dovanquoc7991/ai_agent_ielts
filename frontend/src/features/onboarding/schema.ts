import { z } from 'zod'
import { greetingName, type OnboardingPayload, type User } from '../../api'
import type { Translate } from '../../i18n/types'
import { dateBounds, isValidIsoDate } from './dates'
import {
  AVATAR_EMOJIS,
  AVATAR_PRESETS,
  BANDS,
  CURRENT_LEVELS,
  formatBand,
  GENDERS,
  STUDY_PURPOSES,
  type AvatarEmoji,
  type AvatarPreset,
  type CurrentLevel,
  type Gender,
  type StudyPurpose,
} from './options'
import type { ProfilePayload } from '../../api'
import { isAvatarPreset } from '../../components/ui/avatarAssets'

/**
 * Form state of the onboarding survey (the profile Edit view uses it for the avatar picker). '' = not chosen.
 * `nickname` is the "What should we call you?" answer.
 */
export interface OnboardingValues {
  nickname: string
  date_of_birth: string
  gender: Gender | ''
  avatar_id: AvatarPreset | 'uploaded' | 'legacy' | ''
  avatar_emoji: AvatarEmoji | ''
  avatar_image: File | null
  study_purpose: StudyPurpose | ''
  current_level: CurrentLevel | ''
  target_band: string
  exam_date: string
  no_exam_date: boolean
}

export type OnboardingField = keyof OnboardingValues

/** Fields per wizard step, in focus order. */
export const STEP_FIELDS: readonly (readonly OnboardingField[])[] = [
  ['nickname'],
  ['avatar_id', 'avatar_image', 'date_of_birth', 'gender'],
  ['study_purpose'],
  ['current_level'],
  ['target_band', 'exam_date', 'no_exam_date'],
]

/** API keys the forms render (server 422 errors on these are shown on the field). */
export const API_FIELDS = [
  'nickname',
  'date_of_birth',
  'gender',
  'avatar_id',
  'avatar_image',
  'avatar_emoji',
  'study_purpose',
  'current_level',
  'target_band',
  'exam_date',
] as const

/** Survey fields the API requires (once set, they cannot be cleared again). */
const REQUIRED_FIELDS = ['date_of_birth', 'avatar_id', 'study_purpose', 'current_level', 'target_band'] as const
type RequiredField = (typeof REQUIRED_FIELDS)[number]

/** Choice from a list, or '' when the field may stay empty. */
function choice<T extends string>(list: readonly T[], message: string, optional: boolean) {
  return z.enum(optional ? ['' as const, ...list] : [...list], { error: message })
}

export interface OnboardingSchemaOptions {
  /**
   * Profile editing: the saved values. Fields the user never filled may stay empty, and an
   * unchanged exam date is accepted even if it is now in the past. Without it (the survey) every
   * required field must be answered.
   */
  initial?: OnboardingValues
  today?: Date
}

/** Which survey fields must be filled: all for the survey; on the profile, those already set. */
export function requiredFields(initial?: OnboardingValues): Record<RequiredField, boolean> {
  return Object.fromEntries(REQUIRED_FIELDS.map((f) => [f, !initial || initial[f] !== ''])) as Record<RequiredField, boolean>
}

/** Mirrors POST /me/onboarding and PATCH /me (docs/api/API_CONTRACT.md). The server stays authoritative. */
export function createOnboardingSchema(t: Translate, opts: OnboardingSchemaOptions = {}): z.ZodType<OnboardingValues> {
  const { initial, today = new Date() } = opts
  const { dobMax, dobAfter, examMin, examMax } = dateBounds(today)
  const required = requiredFields(initial)
  return z
    .object({
      nickname: z
        .string()
        .trim()
        .min(1, t('onboarding.errors.nameRequired'))
        .max(60, t('validation.maxChars', { max: 60 })),
      date_of_birth: z
        .string()
        .refine((v) => v !== '' || !required.date_of_birth, t('onboarding.errors.dobRequired'))
        .refine((v) => v === '' || isValidIsoDate(v), t('onboarding.errors.dateInvalid'))
        .refine((v) => !isValidIsoDate(v) || (v <= dobMax && v > dobAfter), t('onboarding.errors.dobRange')),
      gender: z.enum(['' as const, ...GENDERS]),
      avatar_id: choice([...AVATAR_PRESETS, 'uploaded', 'legacy'] as const, t('onboarding.errors.avatarRequired'), !required.avatar_id),
      avatar_emoji: z.enum(['' as const, ...AVATAR_EMOJIS]),
      avatar_image: z
        .custom<File | null>((v) => v === null || (typeof File !== 'undefined' && v instanceof File))
        .refine((file) => !file || file.size <= 2 * 1024 * 1024, t('onboarding.errors.avatarFileSize'))
        .refine(
          (file) => !file || ['image/png', 'image/jpeg'].includes(file.type),
          t('onboarding.errors.avatarFileType'),
        ),
      study_purpose: choice(STUDY_PURPOSES, t('onboarding.errors.purposeRequired'), !required.study_purpose),
      current_level: choice(CURRENT_LEVELS, t('onboarding.errors.levelRequired'), !required.current_level),
      target_band: choice(BANDS, t('onboarding.errors.bandRequired'), !required.target_band),
      // A disabled input ("Not booked yet") reads as undefined.
      exam_date: z
        .string()
        .optional()
        .transform((v) => v ?? ''),
      no_exam_date: z.boolean(),
    })
    .superRefine((v, ctx) => {
      if (v.avatar_id === 'uploaded' && !v.avatar_image && initial?.avatar_id !== 'uploaded') {
        ctx.addIssue({ code: 'custom', path: ['avatar_id'], message: t('onboarding.errors.avatarRequired') })
      }
      if (v.no_exam_date || v.exam_date === '') return
      if (!isValidIsoDate(v.exam_date)) {
        ctx.addIssue({ code: 'custom', path: ['exam_date'], message: t('onboarding.errors.dateInvalid') })
      } else if (v.exam_date !== initial?.exam_date && (v.exam_date < examMin || v.exam_date > examMax)) {
        // Only a new date is range-checked: a saved date may have passed since.
        ctx.addIssue({ code: 'custom', path: ['exam_date'], message: t('onboarding.errors.examRange') })
      }
    })
}

/**
 * Current profile values as form state. Until a nickname is set it is prefilled with the first word
 * of the sign-up name, so a plain Continue does not store the full name as the nickname.
 */
export function valuesFromUser(user: User | null): OnboardingValues {
  const goals = user?.learning_goals
  return {
    nickname: user ? greetingName(user) : '',
    date_of_birth: user?.date_of_birth ?? '',
    gender: user?.gender ?? '',
    avatar_id: user?.avatar_id ?? (user?.avatar_image_url ? 'uploaded' : user?.avatar_emoji ? 'legacy' : ''),
    avatar_emoji: user?.avatar_emoji ?? '',
    avatar_image: null,
    study_purpose: goals?.study_purpose ?? '',
    current_level: goals?.current_level ?? '',
    target_band: formatBand(goals?.target_band),
    exam_date: goals?.exam_date ?? '',
    // Only a completed profile without a date means "not booked yet".
    no_exam_date: Boolean(user?.onboarding_completed && goals && !goals.exam_date),
  }
}

/** Validated form state -> request body (numbers and nulls as the API expects). */
export function toPayload(v: OnboardingValues): OnboardingPayload {
  return {
    nickname: v.nickname.trim(),
    date_of_birth: v.date_of_birth,
    gender: v.gender === '' ? null : v.gender,
    ...(isAvatarPreset(v.avatar_id) ? { avatar_id: v.avatar_id } : {}),
    ...(v.avatar_id === 'legacy' && v.avatar_emoji ? { avatar_emoji: v.avatar_emoji } : {}),
    ...(v.avatar_image ? { avatar_image: v.avatar_image } : {}),
    study_purpose: v.study_purpose as StudyPurpose,
    current_level: v.current_level as CurrentLevel,
    target_band: Number(v.target_band),
    exam_date: examDateOf(v),
  }
}

/** Effective exam date (null when "Not booked yet" or empty). */
function examDateOf(v: OnboardingValues): string | null {
  return v.no_exam_date || !v.exam_date ? null : v.exam_date
}

/**
 * PATCH /me body: only the survey fields that changed (name and nickname are not included). Empty
 * choices are never sent, so required fields are not cleared.
 */
export function changedProfileFields(values: OnboardingValues, initial: OnboardingValues): ProfilePayload {
  const out: ProfilePayload = {}
  if (values.date_of_birth !== initial.date_of_birth && values.date_of_birth) out.date_of_birth = values.date_of_birth
  if (values.gender !== initial.gender) out.gender = values.gender === '' ? null : values.gender
  if (values.avatar_image) out.avatar_image = values.avatar_image
  else if (isAvatarPreset(values.avatar_id) && values.avatar_id !== initial.avatar_id) out.avatar_id = values.avatar_id
  if (values.study_purpose !== initial.study_purpose && values.study_purpose) out.study_purpose = values.study_purpose
  if (values.current_level !== initial.current_level && values.current_level) out.current_level = values.current_level
  if (values.target_band !== initial.target_band && values.target_band) out.target_band = Number(values.target_band)
  if (examDateOf(values) !== examDateOf(initial)) out.exam_date = examDateOf(values)
  return out
}

/** Element ids for the fields (prefix keeps the wizard and the profile card apart). */
export function fieldIds(prefix: string): Record<OnboardingField, string> {
  return {
    nickname: `${prefix}-nickname`,
    date_of_birth: `${prefix}-dob`,
    gender: `${prefix}-gender`,
    avatar_id: `${prefix}-avatar`,
    avatar_emoji: `${prefix}-avatar-legacy`,
    avatar_image: `${prefix}-avatar-upload-button`,
    study_purpose: `${prefix}-purpose`,
    current_level: `${prefix}-level`,
    target_band: `${prefix}-band`,
    exam_date: `${prefix}-exam-date`,
    no_exam_date: `${prefix}-no-exam-date`,
  }
}

/** Focuses a field by id; for a radio group, its checked (or first) radio. */
export function focusField(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  const target = el.tagName === 'FIELDSET' ? (el.querySelector<HTMLInputElement>('input:checked') ?? el.querySelector('input')) : el
  target?.focus()
}
