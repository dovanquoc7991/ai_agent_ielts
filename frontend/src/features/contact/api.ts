import { api, isApiError } from '../../api'

export interface ContactPayload {
  name: string
  email: string
  subject?: string
  message: string
  /** Optional; the server trims it and collapses whitespace. */
  phone?: string
  /** Cloudflare Turnstile token (ADR-011); required when the server has a secret. Single use. */
  turnstile_token?: string
  /** Honeypot; only present when a bot filled it. */
  website?: string
}

export function postContact(body: ContactPayload, signal?: AbortSignal) {
  return api.post<{ message: string }>('/api/v1/contact', body, { signal })
}

/** Fields of the contact page form. */
export const CONTACT_FIELDS = ['name', 'email', 'subject', 'message'] as const
export type ContactField = (typeof CONTACT_FIELDS)[number]
/** Every field the endpoint can report a 422 error for. */
const CONTACT_SERVER_FIELDS = [...CONTACT_FIELDS, 'phone', 'turnstile_token'] as const
export type ContactServerField = (typeof CONTACT_SERVER_FIELDS)[number]

export const GENERIC_ERROR = 'Could not send your message. Check your connection and try again.'
export const OFFLINE_ERROR = 'You appear to be offline.'
export const RATE_LIMIT_FALLBACK = 'Too many messages. Please try again in a few minutes.'

export type ContactFailure =
  | { kind: 'validation'; fields: Partial<Record<ContactServerField, string>> }
  | { kind: 'rate_limited'; message: string; retryAfter?: number }
  | { kind: 'error'; message: string }

/** "Try again in 3 minutes" when Retry-After is known and at most an hour, else a generic line. */
export function rateLimitMessage(retryAfterSeconds?: number): string {
  if (retryAfterSeconds && retryAfterSeconds > 0 && retryAfterSeconds <= 3600) {
    const minutes = Math.ceil(retryAfterSeconds / 60)
    return `Too many messages. Please try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
  }
  return RATE_LIMIT_FALLBACK
}

/** Maps a failed POST to what the form shows: 422 per-field, 429 with Retry-After, or generic. */
export function classifyContactError(error: unknown, online = true): ContactFailure {
  if (isApiError(error)) {
    if (error.status === 422 && error.errors) {
      const fields: Partial<Record<ContactServerField, string>> = {}
      for (const f of CONTACT_SERVER_FIELDS) {
        const first = error.errors[f]?.[0]
        if (first) fields[f] = first
      }
      if (Object.keys(fields).length > 0) return { kind: 'validation', fields }
    }
    if (error.status === 429 || error.code === 'rate_limited') {
      return { kind: 'rate_limited', message: rateLimitMessage(error.retryAfter), retryAfter: error.retryAfter }
    }
  }
  return { kind: 'error', message: online ? GENERIC_ERROR : OFFLINE_ERROR }
}
