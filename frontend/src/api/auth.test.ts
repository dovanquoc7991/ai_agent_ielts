import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, requested } from '../test/helpers'
import { api, setUnauthorizedHandler } from './client'
import { ApiError } from './errors'
import { login, verifyEmail } from './auth'

function clearCookies() {
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
}

beforeEach(clearCookies)
afterEach(() => {
  vi.unstubAllGlobals()
  clearCookies()
})

describe('CSRF handling', () => {
  it('fetches the csrf cookie before the first state-changing request and sends X-XSRF-TOKEN', async () => {
    const fn = mockFetch((url) => {
      if (url.pathname === '/sanctum/csrf-cookie') {
        document.cookie = 'XSRF-TOKEN=abc%3D123; path=/'
        return { status: 204 }
      }
      return { body: { data: { id: 1 } } }
    })
    await api.post('/api/v1/auth/login', { email: 'a@b.test', password: 'x' })
    expect(requested(fn)).toEqual(['/sanctum/csrf-cookie', '/api/v1/auth/login'])
    const init = fn.mock.calls[1][1] as RequestInit
    expect((init.headers as Record<string, string>)['X-XSRF-TOKEN']).toBe('abc=123')
    expect(init.credentials).toBe('include')
  })

  it('refreshes the cookie once and retries once on 419', async () => {
    document.cookie = 'XSRF-TOKEN=stale; path=/'
    let posts = 0
    const fn = mockFetch((url) => {
      if (url.pathname === '/sanctum/csrf-cookie') {
        document.cookie = 'XSRF-TOKEN=fresh; path=/'
        return { status: 204 }
      }
      posts += 1
      return posts === 1
        ? { status: 419, body: { message: 'CSRF token mismatch.', code: 'csrf_token_mismatch' } }
        : { body: { data: { id: 7 } } }
    })
    const res = await api.post<{ data: { id: number } }>('/api/v1/auth/login', {})
    expect(res.data.id).toBe(7)
    expect(requested(fn)).toEqual(['/api/v1/auth/login', '/sanctum/csrf-cookie', '/api/v1/auth/login'])
    const retryHeaders = fn.mock.calls[2][1]?.headers as Record<string, string>
    expect(retryHeaders['X-XSRF-TOKEN']).toBe('fresh')
  })

  it('gives up after a second 419 (no retry loop)', async () => {
    document.cookie = 'XSRF-TOKEN=stale; path=/'
    const fn = mockFetch((url) =>
      url.pathname === '/sanctum/csrf-cookie'
        ? { status: 204 }
        : { status: 419, body: { message: 'x', code: 'csrf_token_mismatch' } },
    )
    await expect(api.post('/api/v1/auth/logout')).rejects.toMatchObject({ status: 419 })
    expect(requested(fn).filter((p) => p === '/api/v1/auth/logout')).toHaveLength(2)
  })

  it('does not retry safe methods on 419', async () => {
    const fn = mockFetch(() => ({ status: 419, body: { message: 'x', code: 'csrf_token_mismatch' } }))
    await expect(api.get('/api/v1/me')).rejects.toBeInstanceOf(ApiError)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe('401 handling', () => {
  it('notifies the global handler, except for opted-out calls', async () => {
    document.cookie = 'XSRF-TOKEN=t; path=/'
    mockFetch(() => ({ status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } }))
    const handler = vi.fn()
    const off = setUnauthorizedHandler(handler)
    await expect(api.get('/api/v1/account/overview')).rejects.toMatchObject({ status: 401 })
    expect(handler).toHaveBeenCalledTimes(1)
    // /me bootstrap and login are guest-friendly: a 401 there is not "session expired".
    await expect(api.get('/api/v1/me', { skipAuthHandler: true })).rejects.toBeTruthy()
    await expect(login({ email: 'a@b.test', password: 'x' })).rejects.toBeTruthy()
    expect(handler).toHaveBeenCalledTimes(1)
    off()
  })
})

describe('auth endpoints', () => {
  it('forwards the four emailed values to the verify endpoint', async () => {
    document.cookie = 'XSRF-TOKEN=t; path=/'
    const fn = mockFetch(() => ({ body: { message: 'ok', data: { email_verified: true } } }))
    await verifyEmail({ id: '5', hash: 'abc123', expires: '1700000000', signature: 'sig==' })
    const [input, init] = fn.mock.calls[0]
    const url = new URL(String(input))
    expect(url.pathname).toBe('/api/v1/auth/email/verify/5/abc123')
    expect(url.searchParams.get('expires')).toBe('1700000000')
    expect(url.searchParams.get('signature')).toBe('sig==')
    expect(init?.method).toBe('POST')
  })
})
