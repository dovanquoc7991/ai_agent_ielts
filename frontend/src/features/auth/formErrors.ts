import { isApiError } from '../../api'

export const MSG = {
  credentials: 'Email or password is incorrect.',
  network: "We couldn't reach the server. Check your connection and try again.",
  server: 'Something went wrong on our side. Please try again.',
  suspended: "This account can't be used right now. Contact support.",
} as const

export type FormFailure =
  /** Field-level messages (first per field) plus texts for keys the form does not render. */
  | { kind: 'fields'; fields: Record<string, string>; unmapped: string[] }
  | { kind: 'credentials' }
  | { kind: 'throttled'; retryAfter?: number }
  | { kind: 'suspended' }
  | { kind: 'network' }
  | { kind: 'server'; requestId?: string }

interface ClassifyOptions {
  /** Login: every credential-like failure becomes the single fixed message, no field shown. */
  login?: boolean
  /** Field names the form renders. */
  fields: readonly string[]
}

/** Single source of truth for mapping failed auth requests to form UI (spec 3.1). */
export function classifyFormError(error: unknown, opts: ClassifyOptions): FormFailure {
  if (!isApiError(error)) return { kind: 'server' }
  if (error.status === 0) return { kind: 'network' }
  if (error.status === 429 || error.code === 'rate_limited') {
    return { kind: 'throttled', retryAfter: error.retryAfter }
  }
  if (opts.login) {
    // Never discriminate unknown email, wrong password or any 422 text: no enumeration.
    if (error.status === 422 || error.status === 401) return { kind: 'credentials' }
  }
  if (error.status === 403 && error.code === 'forbidden') return { kind: 'suspended' }
  if (error.status === 422 && error.errors) {
    const fields: Record<string, string> = {}
    const unmapped: string[] = []
    for (const [key, messages] of Object.entries(error.errors)) {
      const first = messages[0]
      if (!first) continue
      if (opts.fields.includes(key)) fields[key] = first
      else unmapped.push(first)
    }
    return { kind: 'fields', fields, unmapped }
  }
  return { kind: 'server', requestId: error.requestId }
}
