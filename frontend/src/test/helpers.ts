import { vi } from 'vitest'

export interface MockReply {
  status?: number
  body?: unknown
  headers?: Record<string, string>
}

export type Handler = (url: URL, init: RequestInit | undefined) => MockReply | undefined

/**
 * Stubs global fetch with a handler that sees the full URL (query string included).
 * Unhandled requests get the 404 error envelope, except the startup probe GET /api/v1/auth/session,
 * which answers like the real endpoint does for a guest (200 {data: null}).
 */
export function mockFetch(handler: Handler) {
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const reply =
      handler(url, init) ??
      (url.pathname === '/api/v1/auth/session' ? { body: { data: null } } : undefined)
    if (!reply) {
      return Response.json(
        { message: 'Not found', code: 'not_found', request_id: 'req-test-0001' },
        { status: 404 },
      )
    }
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { 'Content-Type': 'application/json', ...reply.headers },
    })
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

/** Paths requested through the mock, with query strings. */
export const requested = (fn: ReturnType<typeof mockFetch>) =>
  fn.mock.calls.map(([input]) => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url)
    return u.pathname + u.search
  })

/** Replaces window.matchMedia with a size-based evaluator (and an optional reduced-motion flag). */
export function setViewport(width: number, reducedMotion = false, height = 900) {
  const evaluate = (q: string): boolean => {
    if (q.includes('prefers-reduced-motion')) return reducedMotion
    // A comma-separated list matches when any of its queries does.
    if (q.includes(',')) return q.split(',').some(evaluate)
    const min = /min-width:\s*(\d+)px/.exec(q)
    const max = /max-width:\s*(\d+)px/.exec(q)
    if (min && width < Number(min[1])) return false
    if (max && width > Number(max[1])) return false
    const portrait = q.includes('orientation: portrait')
    if (portrait && height < width) return false
    const minHeight = /min-height:\s*(\d+)px/.exec(q)
    if (minHeight && height < Number(minHeight[1])) return false
    return Boolean(min || max || portrait)
  }
  window.matchMedia = ((query: string) => ({
    matches: evaluate(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia
}

export function resetViewport() {
  // jsdom does not define matchMedia, so removing the stub restores the default.
  delete (window as { matchMedia?: unknown }).matchMedia
}

/** jsdom lacks the native dialog API. */
export function polyfillDialog() {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
}

/** Factory for API-shaped packages. */
export function makePackage(over: Record<string, unknown> = {}) {
  return {
    id: 1,
    slug: 'api-pack',
    name: 'API Pack',
    short_description: 'From the API',
    type: 'TEST_QUANTITY',
    price: { amount: 5900, currency: 'USD' },
    original_price: null,
    discount_percent: null,
    tests_total: 20,
    unlimited_tests: false,
    validity: { value: 1, unit: 'MONTH' },
    expires_with_duration: true,
    is_featured: false,
    max_quantity_per_order: 5,
    features: [{ label: 'Feature from API', feature_key: null, is_highlight: false }],
    ...over,
  }
}

export const listOf = (data: unknown[], meta: Record<string, unknown> = {}) => ({
  data,
  links: {},
  meta: { current_page: 1, per_page: 12, total: data.length, last_page: 1, ...meta },
})
