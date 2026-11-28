import type { FieldErrors, FieldValues, Resolver } from 'react-hook-form'
import { z } from 'zod'

/** Mirrors docs/api-contract.md. The server stays authoritative and its 422 text wins. */
export const PASSWORD_RULES = { min: 10, max: 72 } as const

const emailField = z
  .string()
  .trim()
  .min(1, 'Enter your email address.')
  .max(254, 'Use 254 characters or fewer.')
  .pipe(z.email('Enter a valid email address.'))

const newPassword = z
  .string()
  .min(1, 'Enter a password.')
  .min(PASSWORD_RULES.min, `Use at least ${PASSWORD_RULES.min} characters.`)
  // The server limit is in UTF-8 bytes (bcrypt), so accented letters count as 2 or more.
  .refine(
    (v) => new TextEncoder().encode(v).length <= PASSWORD_RULES.max,
    `Use ${PASSWORD_RULES.max} bytes or fewer (accented characters count as more than one).`,
  )
  .refine((v) => /\p{Ll}/u.test(v), 'Include a lowercase letter.')
  .refine((v) => /\p{Lu}/u.test(v), 'Include an uppercase letter.')
  .refine((v) => /\d/.test(v), 'Include a number.')

const nameField = z
  .string()
  .trim()
  .min(1, 'Enter your full name.')
  .min(2, 'Use at least 2 characters.')
  .max(120, 'Use 120 characters or fewer.')

export const loginSchema = z.object({
  email: emailField,
  // No length or composition rule on login: never reveal policy, and old passwords keep working.
  password: z.string().min(1, 'Enter your password.'),
})
export type LoginValues = z.infer<typeof loginSchema>

export const registerSchema = z
  .object({
    name: nameField,
    email: emailField,
    password: newPassword,
    password_confirmation: z.string().min(1, 'Confirm your password.'),
    terms: z.boolean().refine((v) => v, 'You must accept the terms to create an account.'),
  })
  .superRefine((v, ctx) => {
    if (v.password_confirmation && v.password !== v.password_confirmation) {
      ctx.addIssue({ code: 'custom', path: ['password_confirmation'], message: 'Passwords do not match.' })
    }
    if (v.password && v.email && v.password.toLowerCase() === v.email.trim().toLowerCase()) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'Choose a password different from your email.' })
    }
  })
export type RegisterValues = z.infer<typeof registerSchema>

export const forgotSchema = z.object({ email: emailField })
export type ForgotValues = z.infer<typeof forgotSchema>

export const resetSchema = z
  .object({ password: newPassword, password_confirmation: z.string().min(1, 'Confirm your password.') })
  .superRefine((v, ctx) => {
    if (v.password_confirmation && v.password !== v.password_confirmation) {
      ctx.addIssue({ code: 'custom', path: ['password_confirmation'], message: 'Passwords do not match.' })
    }
  })
export type ResetValues = z.infer<typeof resetSchema>

export const profileSchema = z.object({
  name: nameField,
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[0-9+()\-. ]{6,32}$/.test(v), 'Use 6 to 32 digits, spaces or + ( ) - .'),
})
export type ProfileValues = z.infer<typeof profileSchema>

export const passwordChangeSchema = z
  .object({
    current_password: z.string().min(1, 'Enter your current password.'),
    password: newPassword,
    password_confirmation: z.string().min(1, 'Confirm your new password.'),
  })
  .superRefine((v, ctx) => {
    if (v.password_confirmation && v.password !== v.password_confirmation) {
      ctx.addIssue({ code: 'custom', path: ['password_confirmation'], message: 'Passwords do not match.' })
    }
    if (v.password && v.current_password && v.password === v.current_password) {
      ctx.addIssue({
        code: 'custom',
        path: ['password'],
        message: 'Choose a password different from your current one.',
      })
    }
  })
export type PasswordChangeValues = z.infer<typeof passwordChangeSchema>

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
