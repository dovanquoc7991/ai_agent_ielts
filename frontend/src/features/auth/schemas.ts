import type { FieldErrors, FieldValues, Resolver } from 'react-hook-form'
import { z } from 'zod'
import type { Translate } from '../../i18n/types'

/** Mirrors docs/api-contract.md. The server stays authoritative and its 422 text wins. */
export const PASSWORD_RULES = { min: 10, max: 72 } as const

/**
 * Field rules shared by the schemas. Messages come from `t` so they follow the active locale:
 * pages build their schema with `useMemo(() => createLoginSchema(t), [t])`.
 */
function fields(t: Translate) {
  const email = z
    .string()
    .trim()
    .min(1, t('validation.emailRequired'))
    .max(254, t('validation.maxChars', { max: 254 }))
    .pipe(z.email(t('validation.emailInvalid')))

  const newPassword = z
    .string()
    .min(1, t('validation.passwordRequired'))
    .min(PASSWORD_RULES.min, t('validation.minChars', { min: PASSWORD_RULES.min }))
    // The server limit is in UTF-8 bytes (bcrypt), so accented letters count as 2 or more.
    .refine(
      (v) => new TextEncoder().encode(v).length <= PASSWORD_RULES.max,
      t('validation.passwordMaxBytes', { max: PASSWORD_RULES.max }),
    )
    .refine((v) => /\p{Ll}/u.test(v), t('validation.passwordLower'))
    .refine((v) => /\p{Lu}/u.test(v), t('validation.passwordUpper'))
    .refine((v) => /\d/.test(v), t('validation.passwordDigit'))

  const name = z
    .string()
    .trim()
    .min(1, t('validation.nameRequired'))
    .min(2, t('validation.minChars', { min: 2 }))
    .max(120, t('validation.maxChars', { max: 120 }))

  return { email, newPassword, name }
}

export function createLoginSchema(t: Translate) {
  return z.object({
    email: fields(t).email,
    // No length or composition rule on login: never reveal policy, and old passwords keep working.
    password: z.string().min(1, t('validation.loginPasswordRequired')),
    remember: z.boolean(),
  })
}
export type LoginValues = z.infer<ReturnType<typeof createLoginSchema>>

export function createRegisterSchema(t: Translate) {
  const f = fields(t)
  return z
    .object({
      name: f.name,
      email: f.email,
      password: f.newPassword,
      password_confirmation: z.string().min(1, t('validation.confirmRequired')),
      terms: z.boolean().refine((v) => v, t('validation.termsRequired')),
    })
    .superRefine((v, ctx) => {
      if (v.password_confirmation && v.password !== v.password_confirmation) {
        ctx.addIssue({ code: 'custom', path: ['password_confirmation'], message: t('validation.passwordMismatch') })
      }
      if (v.password && v.email && v.password.toLowerCase() === v.email.trim().toLowerCase()) {
        ctx.addIssue({ code: 'custom', path: ['password'], message: t('validation.passwordSameAsEmail') })
      }
    })
}
export type RegisterValues = z.infer<ReturnType<typeof createRegisterSchema>>

export function createForgotSchema(t: Translate) {
  return z.object({ email: fields(t).email })
}
export type ForgotValues = z.infer<ReturnType<typeof createForgotSchema>>

export function createResetSchema(t: Translate) {
  return z
    .object({
      password: fields(t).newPassword,
      password_confirmation: z.string().min(1, t('validation.confirmRequired')),
    })
    .superRefine((v, ctx) => {
      if (v.password_confirmation && v.password !== v.password_confirmation) {
        ctx.addIssue({ code: 'custom', path: ['password_confirmation'], message: t('validation.passwordMismatch') })
      }
    })
}
export type ResetValues = z.infer<ReturnType<typeof createResetSchema>>

/** Profile Edit view (PATCH /me): full name, nickname (optional, max 60) and phone. */
export function createProfileSchema(t: Translate) {
  return z.object({
    name: fields(t).name,
    nickname: z
      .string()
      .trim()
      .max(60, t('validation.maxChars', { max: 60 })),
    phone: z
      .string()
      .trim()
      .refine((v) => v === '' || /^[0-9+()\-. ]{6,32}$/.test(v), t('validation.phoneFormat')),
  })
}
export type ProfileValues = z.infer<ReturnType<typeof createProfileSchema>>

export function createPasswordChangeSchema(t: Translate) {
  return z
    .object({
      current_password: z.string().min(1, t('validation.currentPasswordRequired')),
      password: fields(t).newPassword,
      password_confirmation: z.string().min(1, t('validation.confirmNewRequired')),
    })
    .superRefine((v, ctx) => {
      if (v.password_confirmation && v.password !== v.password_confirmation) {
        ctx.addIssue({ code: 'custom', path: ['password_confirmation'], message: t('validation.passwordMismatch') })
      }
      if (v.password && v.current_password && v.password === v.current_password) {
        ctx.addIssue({
          code: 'custom',
          path: ['password'],
          message: t('validation.passwordSameAsCurrent'),
        })
      }
    })
}
export type PasswordChangeValues = z.infer<ReturnType<typeof createPasswordChangeSchema>>

/**
 * react-hook-form resolver backed by zod (same pattern as features/contact/schema.ts).
 * First message per field wins. Passwords are never trimmed or altered.
 */
export function zodResolver<T extends FieldValues>(schema: z.ZodType<T>): Resolver<T> {
  return async (values) => {
    const result = schema.safeParse(values)
    if (result.success) return { values: result.data, errors: {} }
    const errors: Record<string, { type: string; message: string }> = {}
    for (const issue of result.error.issues) {
      const key = issue.path.join('.')
      if (key && !errors[key]) errors[key] = { type: issue.code, message: issue.message }
    }
    return { values: {}, errors: errors as FieldErrors<T> }
  }
}
