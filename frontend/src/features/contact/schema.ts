import type { FieldErrors, Resolver } from 'react-hook-form'
import { z } from 'zod'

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
export const contactResolver: Resolver<ContactValues> = async (values) => {
  const result = contactSchema.safeParse(values)
  if (result.success) return { values: result.data, errors: {} }
  const errors: FieldErrors<ContactValues> = {}
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof ContactValues | undefined
    if (key && !errors[key]) errors[key] = { type: issue.code, message: issue.message }
  }
  return { values: {}, errors }
}
