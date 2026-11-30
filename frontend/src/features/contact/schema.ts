import type { FieldErrors, FieldValues, Resolver } from 'react-hook-form'
import { z } from 'zod'
import type { Translate } from '../../i18n/types'

/** Mirrors the server rules in docs/api-contract.md (POST /api/v1/contact). */
export const CONTACT_LIMITS = {
  nameMin: 2,
  nameMax: 120,
  emailMax: 254,
  subjectMax: 200,
  messageMin: 10,
  messageMax: 5000,
} as const

export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter your full name.')
    .min(CONTACT_LIMITS.nameMin, `Use at least ${CONTACT_LIMITS.nameMin} characters.`)
    .max(CONTACT_LIMITS.nameMax, `Use ${CONTACT_LIMITS.nameMax} characters or fewer.`),
  email: z
    .string()
    .trim()
    .min(1, 'Enter your email address.')
    .max(CONTACT_LIMITS.emailMax, `Use ${CONTACT_LIMITS.emailMax} characters or fewer.`)
    .pipe(z.email('Enter a valid email address.')),
  subject: z.string().trim().max(CONTACT_LIMITS.subjectMax, `Use ${CONTACT_LIMITS.subjectMax} characters or fewer.`),
  message: z
    .string()
    .trim()
    .min(1, 'Enter your message.')
    .min(CONTACT_LIMITS.messageMin, `Use at least ${CONTACT_LIMITS.messageMin} characters.`)
    .max(CONTACT_LIMITS.messageMax, `Use ${CONTACT_LIMITS.messageMax} characters or fewer.`),
  /** Honeypot: humans never see or fill it. Not validated (the server discards bot posts). */
  website: z.string(),
})

export type ContactValues = z.infer<typeof contactSchema>

/** sessionStorage key of the unsent contact form draft (cleared on submit and on logout). */
export const CONTACT_DRAFT_KEY = 'contact-draft'

export function clearContactDraft(): void {
  try {
    sessionStorage.removeItem(CONTACT_DRAFT_KEY)
  } catch {
    /* ignore */
  }
}

export const EMPTY_CONTACT: ContactValues = { name: '', email: '', subject: '', message: '', website: '' }

/** react-hook-form resolver backed by zod (no extra dependency). First message per field wins. */
export function zodFormResolver<T extends FieldValues>(schema: z.ZodType<T, FieldValues>): Resolver<T> {
  return async (values) => {
    const result = schema.safeParse(values)
    if (result.success) return { values: result.data, errors: {} }
    const errors: FieldErrors<T> = {}
    for (const issue of result.error.issues) {
      const key = issue.path[0] as keyof T | undefined
      if (key && !errors[key]) (errors as Record<keyof T, unknown>)[key] = { type: issue.code, message: issue.message }
    }
    return { values: {}, errors }
  }
}

export const contactResolver: Resolver<ContactValues> = zodFormResolver(contactSchema)

/* ---------- Overview "Get advice today" panel (phone, no subject) ---------- */

/**
 * Server rule for the optional phone (POST /api/v1/contact), checked after trimming and collapsing
 * spaces: 8 to 20 of `+ 0-9 space ( ) - .`, at least 8 of them digits.
 */
export const PHONE_PATTERN = /^(?=(?:\D*\d){8})[+0-9 ()\-.]{8,20}$/

/** Localized schema: build it with `useMemo(() => createAdviceSchema(t), [t])`. */
export function createAdviceSchema(t: Translate) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(1, t('validation.nameRequired'))
      .min(CONTACT_LIMITS.nameMin, t('validation.minChars', { min: CONTACT_LIMITS.nameMin }))
      .max(CONTACT_LIMITS.nameMax, t('validation.maxChars', { max: CONTACT_LIMITS.nameMax })),
    email: z
      .string()
      .trim()
      .min(1, t('validation.emailRequired'))
      .max(CONTACT_LIMITS.emailMax, t('validation.maxChars', { max: CONTACT_LIMITS.emailMax }))
      .pipe(z.email(t('validation.emailInvalid'))),
    phone: z
      .string()
      .transform((v) => v.trim().replace(/\s+/g, ' '))
      .refine((v) => v === '' || PHONE_PATTERN.test(v), t('home.contact.phoneInvalid')),
    message: z
      .string()
      .trim()
      .min(1, t('home.contact.messageRequired'))
      .min(CONTACT_LIMITS.messageMin, t('validation.minChars', { min: CONTACT_LIMITS.messageMin }))
      .max(CONTACT_LIMITS.messageMax, t('validation.maxChars', { max: CONTACT_LIMITS.messageMax })),
    /** Honeypot, as on the contact page. */
    website: z.string(),
  })
}

export type AdviceValues = z.infer<ReturnType<typeof createAdviceSchema>>

export const EMPTY_ADVICE: AdviceValues = { name: '', email: '', phone: '', message: '', website: '' }
