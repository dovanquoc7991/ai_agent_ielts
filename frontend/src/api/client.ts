import { API_URL, DEFAULT_TIMEOUT_MS } from './config'
import { ApiError, parseErrorEnvelope } from './errors'

export type QueryParams = Record<string, string | number | boolean | null | undefined>

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: QueryParams
  /** Serialized as JSON; FormData and Blob (raw bytes, Content-Type from `headers`) are sent as they are. */
  body?: unknown
  headers?: Record<string, string>
  /** Caller abort. Aborting rejects with an AbortError DOMException (never wrapped). */
  signal?: AbortSignal
  /** Overrides DEFAULT_TIMEOUT_MS. */
  timeoutMs?: number
  /** Do not notify the global 401 handler (bootstrap /me, login attempts). */
  skipAuthHandler?: boolean
}

type VerbOptions = Omit<RequestOptions, 'method' | 'body'>

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const CSRF_PATH = '/sanctum/csrf-cookie'

/** `blob:` URLs (the admin preview shows media it fetched itself) are already complete. */
export function buildUrl(path: string, query?: QueryParams): string {
  if (path.startsWith('blob:')) return path
  const url = `${API_URL}${path.startsWith('/') ? path : `/${path}`}`
  if (!query) return url
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue
    params.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v))
  }
  const qs = params.toString()
  return qs ? `${url}?${qs}` : url
}

/** Reads the XSRF-TOKEN cookie set by Sanctum (URL-decoded), if present. */
export function readXsrfToken(): string | undefined {
  if (typeof document === 'undefined') return undefined
  const match = document.cookie.split('; ').find((c) => c.startsWith('XSRF-TOKEN='))
  if (!match) return undefined
  try {
    return decodeURIComponent(match.slice('XSRF-TOKEN='.length))
  } catch {
    return undefined
  }
}

/**
 * GET /sanctum/csrf-cookie. Call before the first state-changing request
 * (request() does this automatically when no XSRF-TOKEN cookie exists).
 */
export async function getCsrfCookie(signal?: AbortSignal): Promise<void> {
  await request<void>(CSRF_PATH, { signal })
}

async function ensureCsrf(signal?: AbortSignal): Promise<string | undefined> {
  let token = readXsrfToken()
  if (!token) {
    await getCsrfCookie(signal)
    token = readXsrfToken()
  }
  return token
}

function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError')
}

function timeoutError(cause?: unknown): ApiError {
  return new ApiError({
    message: 'The request timed out. Please try again.',
    code: 'timeout',
    status: 0,
    cause,
  })
}

/**
 * Typed JSON fetch wrapper: credentials included, Accept JSON, error envelope
 * parsed into ApiError, network and timeout failures mapped to ApiError.
 */
async function execute<T>(path: string, options: RequestOptions): Promise<T> {
  const method = options.method ?? 'GET'
  const external = options.signal
  if (external?.aborted) throw abortError()

  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers }
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData
  const isBlob = typeof Blob !== 'undefined' && options.body instanceof Blob
  // FormData: the browser sets the multipart Content-Type (with boundary) itself. A Blob (raw bytes) keeps the caller's type.
  if (options.body !== undefined && !isForm && !isBlob) headers['Content-Type'] = 'application/json'
  if (!SAFE_METHODS.has(method)) {
    const token = await ensureCsrf(external)
    if (token) headers['X-XSRF-TOKEN'] = token
  }

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const onExternalAbort = () => controller.abort()
  external?.addEventListener('abort', onExternalAbort, { once: true })

  try {
    let response: Response
    let text: string
    try {
      response = await fetch(buildUrl(path, options.query), {
        method,
        headers,
        credentials: 'include',
        body:
          options.body === undefined ? undefined : isForm || isBlob ? (options.body as FormData | Blob) : JSON.stringify(options.body),
        signal: controller.signal,
      })
      text = await response.text()
    } catch (err) {
      if (timedOut) throw timeoutError(err)
      if (external?.aborted) throw abortError()
      throw new ApiError({
        message: 'Could not reach the server. Check your connection and try again.',
        code: 'network_error',
        status: 0,
        cause: err,
      })
    }

    let body: unknown
    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        if (response.ok) {
          throw new ApiError({
            message: 'The server returned an unexpected response.',
            code: 'invalid_response',
            status: response.status,
            requestId: response.headers.get('X-Request-Id') ?? undefined,
          })
        }
      }
    }
    if (!response.ok) throw parseErrorEnvelope(response.status, body, response.headers)
    return body as T
  } finally {
    clearTimeout(timer)
    external?.removeEventListener('abort', onExternalAbort)
  }
}

type UnauthorizedHandler = (error: ApiError) => void
let unauthorizedHandler: UnauthorizedHandler | null = null

/** Registers the single global 401 listener (AuthProvider). Returns an unsubscribe function. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): () => void {
  unauthorizedHandler = handler
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null
  }
}

type OnboardingRequiredHandler = () => void
let onboardingRequiredHandler: OnboardingRequiredHandler | null = null

/**
 * Registers the single global listener for 403 `onboarding_required` (AuthProvider re-reads the
 * user, which opens the onboarding survey). Returns an unsubscribe function.
 */
export function setOnboardingRequiredHandler(handler: OnboardingRequiredHandler | null): () => void {
  onboardingRequiredHandler = handler
  return () => {
    if (onboardingRequiredHandler === handler) onboardingRequiredHandler = null
  }
}

type WriteListener = (path: string) => void
const writeListeners = new Set<WriteListener>()

/** Hears every state-changing request that succeeded. Returns an unsubscribe function. */
export function onWriteSucceeded(listener: WriteListener): () => void {
  writeListeners.add(listener)
  return () => void writeListeners.delete(listener)
}

/**
 * Typed JSON request with Sanctum CSRF recovery: a 419 on a state-changing request refreshes
 * the XSRF cookie once and retries once. A 401 is reported to the global handler so the app
 * can move to the guest state (unless the caller opted out with skipAuthHandler). A 403
 * `onboarding_required` is reported to the onboarding handler.
 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const send = async () => {
    const result = await execute<T>(path, options)
    if (!SAFE_METHODS.has(method)) writeListeners.forEach((listener) => listener(path))
    return result
  }
  try {
    try {
      return await send()
    } catch (err) {
      if (err instanceof ApiError && err.status === 419 && !SAFE_METHODS.has(method) && path !== CSRF_PATH) {
        await getCsrfCookie(options.signal)
        return await send()
      }
      throw err
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && !options.skipAuthHandler && path !== CSRF_PATH) {
      unauthorizedHandler?.(err)
    }
    if (err instanceof ApiError && err.status === 403 && err.code === 'onboarding_required') {
      onboardingRequiredHandler?.()
    }
    throw err
  }
}

export const api = {
  get: <T>(path: string, options?: VerbOptions) => request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: VerbOptions) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: VerbOptions) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: VerbOptions) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: VerbOptions) =>
    request<T>(path, { ...options, method: 'DELETE' }),
}
