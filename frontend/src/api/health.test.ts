import { afterEach, describe, expect, it, vi } from 'vitest'
import { getHealth } from './health'

const ok = { status: 'ok', time: '2026-11-28T10:15:30+00:00' }

function mockFetch(impl: () => Promise<Response>) {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('getHealth', () => {
  it('returns parsed body and calls /api/health with Accept header', async () => {
    const fn = mockFetch(async () => Response.json(ok))
    const ctrl = new AbortController()
    await expect(getHealth(ctrl.signal)).resolves.toEqual(ok)
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/api\/health$/)
    expect(init.signal).toBe(ctrl.signal)
    expect(init.headers).toMatchObject({ Accept: 'application/json' })
  })

  it('throws on non-2xx', async () => {
    mockFetch(async () => new Response('{}', { status: 500 }))
    await expect(getHealth()).rejects.toThrow(/500/)
  })

  it('throws on network failure', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(getHealth()).rejects.toThrow('Failed to fetch')
  })

  it('throws on invalid shape', async () => {
    mockFetch(async () => Response.json({ status: 'bad', time: 1 }))
    await expect(getHealth()).rejects.toThrow(/unexpected/)
  })

  it('throws on non-JSON body', async () => {
    mockFetch(async () => new Response('nope', { status: 200 }))
    await expect(getHealth()).rejects.toThrow(/invalid JSON/)
  })
})
