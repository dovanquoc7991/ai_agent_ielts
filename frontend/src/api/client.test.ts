import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, buildUrl, getCsrfCookie, request } from './client'
import { ApiError, isAbortError } from './errors'
import { getPackage, getPackages } from './packages'
import { getPublicSettings, settingString, settingUrl } from './settings'
import { shouldRetry } from './queryClient'

afterEach(() => {
  vi.unstubAllGlobals()
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
})

/** A fetch mock that never resolves but rejects with AbortError when aborted. */
function hangingFetch() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_res, rej) => {
        init?.signal?.addEventListener('abort', () =>
          rej(new DOMException('aborted', 'AbortError')),
        )
      }),
  )
}

describe('request', () => {
  it('sends credentials, Accept and returns parsed JSON', async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: { a: 1 } }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await request<{ data: { a: number } }>('/api/v1/x', { query: { q: 'a b', page: 2, skip: undefined } })
    expect(res.data.a).toBe(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/api\/v1\/x\?q=a\+b&page=2$/)
    expect(init.credentials).toBe('include')
    expect((init.headers as Record<string, string>).Accept).toBe('application/json')
  })

  it('parses the error envelope into ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { message: 'Invalid', code: 'validation_failed', errors: { email: ['Required'] }, request_id: '01JABC' },
          { status: 422 },
        ),
      ),
    )
    const err = await request('/api/v1/x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    const e = err as ApiError
    expect(e.status).toBe(422)
    expect(e.code).toBe('validation_failed')
    expect(e.message).toBe('Invalid')
    expect(e.errors).toEqual({ email: ['Required'] })
    expect(e.requestId).toBe('01JABC')
  })

  it('falls back to header request id and Retry-After on non-envelope errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>oops</html>', { status: 429, headers: { 'X-Request-Id': 'hdr-12345678', 'Retry-After': '30' } })),
    )
    const e = (await request('/api/v1/x').catch((x: unknown) => x)) as ApiError
    expect(e.code).toBe('http_error')
    expect(e.requestId).toBe('hdr-12345678')
    expect(e.retryAfter).toBe(30)
  })

  it('maps 5xx without envelope to server_error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
    const e = (await request('/api/v1/x').catch((x: unknown) => x)) as ApiError
    expect(e.code).toBe('server_error')
  })

  it('maps fetch rejection to network_error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const e = (await request('/api/v1/x').catch((x: unknown) => x)) as ApiError
    expect(e).toBeInstanceOf(ApiError)
    expect(e.isNetworkError).toBe(true)
    expect(e.status).toBe(0)
  })

  it('rejects invalid JSON on success as invalid_response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 200 })))
    const e = (await request('/api/v1/x').catch((x: unknown) => x)) as ApiError
    expect(e.code).toBe('invalid_response')
  })

  it('times out', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const e = (await request('/api/v1/x', { timeoutMs: 20 }).catch((x: unknown) => x)) as ApiError
    expect(e).toBeInstanceOf(ApiError)
    expect(e.isTimeout).toBe(true)
  })

  it('propagates caller abort as AbortError (not ApiError)', async () => {
    const fetchMock = hangingFetch()
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()
    const p = request('/api/v1/x', { signal: controller.signal })
    controller.abort()
    const e = await p.catch((x: unknown) => x)
    expect(e).not.toBeInstanceOf(ApiError)
    expect(isAbortError(e)).toBe(true)
  })

  it('rejects immediately when the signal is already aborted', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()
    controller.abort()
    const e = await request('/api/v1/x', { signal: controller.signal }).catch((x: unknown) => x)
    expect(isAbortError(e)).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('CSRF', () => {
  it('fetches the csrf cookie once then sends X-XSRF-TOKEN on POST', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/sanctum/csrf-cookie')) {
        document.cookie = 'XSRF-TOKEN=tok%3Dabc; path=/'
        return new Response(null, { status: 204 })
      }
      return Response.json({ ok: true })
    })
    vi.stubGlobal('fetch', fetchMock)
    await api.post('/api/v1/auth/login', { a: 1 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>)['X-XSRF-TOKEN']).toBe('tok=abc')
    expect(init.body).toBe('{"a":1}')
    await api.post('/api/v1/auth/logout')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('getCsrfCookie requests the sanctum endpoint with credentials', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await getCsrfCookie()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/sanctum\/csrf-cookie$/)
    expect(init.credentials).toBe('include')
  })
})

describe('endpoints', () => {
  it('builds package list and detail URLs', async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: [], meta: {} }))
    vi.stubGlobal('fetch', fetchMock)
    await getPackages({ type: 'MONTHLY', featured: true, page: 2 })
    await getPackage('a b')
    const urls = fetchMock.mock.calls.map((c) => (c as unknown as [string])[0])
    expect(urls[0]).toMatch(/\/api\/v1\/packages\?type=MONTHLY&featured=1&page=2$/)
    expect(urls[1]).toMatch(/\/api\/v1\/packages\/a%20b$/)
  })

  it('unwraps public settings', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: { site_name: 'X' } })))
    expect(await getPublicSettings()).toEqual({ site_name: 'X' })
  })

  it('settingString and settingUrl treat empty/unsafe values as unset', () => {
    const s = { a: '  ', b: 'hi', c: 'javascript:alert(1)', d: 'https://x.test/p', e: null }
    expect(settingString(s, 'a')).toBeUndefined()
    expect(settingString(s, 'b')).toBe('hi')
    expect(settingString(s, 'e')).toBeUndefined()
    expect(settingUrl(s, 'c')).toBeUndefined()
    expect(settingUrl(s, 'd')).toBe('https://x.test/p')
  })

  it('buildUrl skips empty params', () => {
    expect(buildUrl('/a', { x: '', y: null, z: 0 })).toMatch(/\/a\?z=0$/)
  })
})

describe('shouldRetry', () => {
  it('retries transient errors only, at most twice', () => {
    const net = new ApiError({ message: 'n', code: 'network_error', status: 0 })
    const nf = new ApiError({ message: 'n', code: 'not_found', status: 404 })
    const limited = new ApiError({ message: 'n', code: 'rate_limited', status: 429, retryAfter: 30 })
    const srv = new ApiError({ message: 'n', code: 'server_error', status: 500 })
    expect(shouldRetry(0, net)).toBe(true)
    expect(shouldRetry(0, srv)).toBe(true)
    expect(shouldRetry(0, limited)).toBe(false)
    expect(shouldRetry(0, nf)).toBe(false)
    expect(shouldRetry(2, net)).toBe(false)
    expect(shouldRetry(0, new Error('x'))).toBe(false)
  })
})
