/** Error codes from the unified envelope (docs/api-contract.md) plus client-side kinds. */
export type ApiErrorCode =
  | 'validation_failed'
  | 'unauthenticated'
  | 'forbidden'
  | 'not_found'
  | 'method_not_allowed'
  | 'conflict'
  | 'onboarding_required'
  | 'csrf_token_mismatch'
  | 'rate_limited'
  | 'server_error'
  | 'http_error'
  | 'network_error'
  | 'timeout'
  | 'invalid_response'

export type FieldErrors = Record<string, string[]>

export interface ApiErrorInit {
  message: string
  code: ApiErrorCode | (string & {})
  status: number
  errors?: FieldErrors
  requestId?: string
  retryAfter?: number
  /** Machine-readable top-level `reason` on commerce 409/422 responses. */
  reason?: string
  /** Top-level `data` of a 409 (the refreshed cart on checkout conflicts), or the details of a refusal (quota, conflict). */
  data?: unknown
  cause?: unknown
}

/** Typed error thrown by the API client for every failure except caller aborts. */
export class ApiError extends Error {
  readonly code: string
  /** HTTP status, or 0 for network/timeout failures. */
  readonly status: number
  readonly errors?: FieldErrors
  readonly requestId?: string
  /** Seconds, from the Retry-After header on 429. */
  readonly retryAfter?: number
  readonly reason?: string
  readonly data?: unknown

  constructor(init: ApiErrorInit) {
    super(init.message, { cause: init.cause })
    this.name = 'ApiError'
    this.code = init.code
    this.status = init.status
    this.errors = init.errors
    this.requestId = init.requestId
    this.retryAfter = init.retryAfter
    this.reason = init.reason
    this.data = init.data
  }

  get isNetworkError(): boolean {
    return this.code === 'network_error'
  }
  get isTimeout(): boolean {
    return this.code === 'timeout'
  }
  get isNotFound(): boolean {
    return this.status === 404
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError
}

export function isAbortError(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { name?: unknown }).name === 'AbortError'
  )
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function parseFieldErrors(v: unknown): FieldErrors | undefined {
  if (!isRecord(v)) return undefined
  const out: FieldErrors = {}
  for (const [k, val] of Object.entries(v)) {
    if (Array.isArray(val)) out[k] = val.filter((x): x is string => typeof x === 'string')
    else if (typeof val === 'string') out[k] = [val]
  }
  return out
}

/** Top-level detail keys of a refusal: `quota` (limits), `conflict` (schedule clash) and `minimum`/`available` (vocabulary games: not enough words). */
function topLevelDetails(body: Record<string, unknown>): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {}
  if (isRecord(body.quota)) out.quota = body.quota
  if (isRecord(body.conflict)) out.conflict = body.conflict
  if (isRecord(body.detail)) out.detail = body.detail
  if (typeof body.minimum === 'number') out.minimum = body.minimum
  if (typeof body.available === 'number') out.available = body.available
  // Speaking finalize (409 segments_missing): the segment numbers to send again.
  if (Array.isArray(body.missing)) out.missing = body.missing
  // Admin vocabulary packs: `word_in_pack` (station), `station_confirm_required` / `rebalance_confirm_required` (learners_started), `topic_in_use` (stations_count).
  if (isRecord(body.station)) out.station = body.station
  if (typeof body.learners_started === 'number') out.learners_started = body.learners_started
  // Bundles: `bundle_not_publishable` (issues[]) and `bundle_required` (bundles[], up to 3).
  if (Array.isArray(body.issues)) out.issues = body.issues
  if (Array.isArray(body.bundles)) out.bundles = body.bundles
  if (typeof body.stations_count === 'number') out.stations_count = body.stations_count
  return Object.keys(out).length > 0 ? out : undefined
}

/** Builds an ApiError from a non-2xx response body (already parsed, may be anything). */
export function parseErrorEnvelope(status: number, body: unknown, headers: Headers): ApiError {
  const headerId = headers.get('X-Request-Id') ?? undefined
  const retry = Number(headers.get('Retry-After'))
  const retryAfter = Number.isFinite(retry) && retry > 0 ? retry : undefined
  const fallbackCode = status >= 500 ? 'server_error' : 'http_error'
  if (isRecord(body)) {
    return new ApiError({
      message:
        typeof body.message === 'string' && body.message ? body.message : `Request failed (${status})`,
      code: typeof body.code === 'string' && body.code ? body.code : fallbackCode,
      status,
      errors: parseFieldErrors(body.errors),
      requestId: typeof body.request_id === 'string' && body.request_id ? body.request_id : headerId,
      retryAfter,
      reason: typeof body.reason === 'string' && body.reason ? body.reason : undefined,
      // Quota and schedule-conflict refusals may carry their details as top-level keys instead of inside `data`.
      data: body.data ?? topLevelDetails(body),
    })
  }
  return new ApiError({
    message: `Request failed (${status})`,
    code: fallbackCode,
    status,
    requestId: headerId,
    retryAfter,
  })
}
