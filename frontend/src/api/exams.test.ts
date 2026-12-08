import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './errors'
import { getStudentExam, grantMedia, listAttempts, quotaRefusalOf, resumeAttempt, saveAnswers, startAttempt, submitAttempt } from './exams'

afterEach(() => {
  vi.unstubAllGlobals()
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
})

function stub(body: unknown, status = 200) {
  const fetchMock = vi.fn(async () => Response.json(body, { status }))
  vi.stubGlobal('fetch', fetchMock)
  return () => {
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    return { url, init, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined }
  }
}

describe('student exam API client', () => {
  it('starts an attempt with the Idempotency-Key header and reports whether it resumed one', async () => {
    document.cookie = 'XSRF-TOKEN=abc; path=/'
    const sent = stub({ data: { id: 'A1' }, meta: { resumed: true } })
    const res = await startAttempt('listening test', { mode: 'SKILL_TEST', client_id: 'c1' }, 'key-1')
    const call = sent()
    expect(call.url).toMatch(/\/api\/v1\/exams\/listening%20test\/attempts$/)
    expect(call.init.method).toBe('POST')
    expect(call.headers['Idempotency-Key']).toBe('key-1')
    expect(call.body).toEqual({ mode: 'SKILL_TEST', client_id: 'c1' })
    expect(res).toEqual({ attempt: { id: 'A1' }, resumed: true })
  })

  it('PUTs answers and POSTs submit with the client id', async () => {
    document.cookie = 'XSRF-TOKEN=abc; path=/'
    let sent = stub({ data: { results: [] } })
    await saveAnswers('A1', { client_id: 'c1', answers: [{ question_id: 'Q1', client_seq: 1, value: 'x' }] })
    expect(sent().init.method).toBe('PUT')
    expect(sent().url).toMatch(/\/api\/v1\/attempts\/A1\/answers$/)

    sent = stub({ data: { attempt: {} } })
    await submitAttempt('A1', { client_id: 'c1' })
    expect(sent().url).toMatch(/\/api\/v1\/attempts\/A1\/submit$/)
    expect(sent().body).toEqual({ client_id: 'c1' })
  })

  it('resumes and grants media with the client id in the body', async () => {
    document.cookie = 'XSRF-TOKEN=abc; path=/'
    let sent = stub({ data: { id: 'A1' } })
    await resumeAttempt('A1', 'c1')
    expect(sent().body).toEqual({ client_id: 'c1' })
    sent = stub({ data: { url: '/x' } })
    await grantMedia('A1', 'M1', 'c1')
    expect(sent().url).toMatch(/\/api\/v1\/attempts\/A1\/media\/M1\/grant$/)
    expect(sent().body).toEqual({ client_id: 'c1' })
  })

  it('reads the exam and the history from their endpoints', async () => {
    let sent = stub({ data: { slug: 's' } })
    await getStudentExam('s')
    expect(sent().url).toMatch(/\/api\/v1\/exams\/s$/)
    sent = stub({ data: [], meta: {} })
    await listAttempts({ status: 'ABANDONED', page: 2 })
    expect(sent().url).toMatch(/\/api\/v1\/attempts\?status=ABANDONED&page=2$/)
  })

  it('exposes the machine-readable reason of a 403 and a 429 so callers never branch on the message', async () => {
    const quota = { mode: 'PART_TEST', tier: 'FREE', limit: 5, used: 4, open: 1, remaining: 0, resets_at: '2027-01-01T00:00:00+07:00', timezone: 'Asia/Ho_Chi_Minh' }
    stub({ message: 'x', code: 'forbidden', reason: 'quota_exceeded', quota, links: { pricing: '/pricing' } }, 403)
    const denied = await getStudentExam('s').catch((e: unknown) => e)
    expect(denied).toBeInstanceOf(ApiError)
    expect((denied as ApiError).status).toBe(403)
    expect((denied as ApiError).reason).toBe('quota_exceeded')
    // The top-level `quota` of the refusal is kept and read back typed.
    expect(quotaRefusalOf((denied as ApiError).data)).toMatchObject({ limit: 5, remaining: 0, tier: 'FREE', resets_at: quota.resets_at })

    stub({ message: 'y', code: 'too_many_requests', reason: 'practice_start_limit' }, 429)
    const limited = await getStudentExam('s').catch((e: unknown) => e)
    expect((limited as ApiError).reason).toBe('practice_start_limit')
  })
})
