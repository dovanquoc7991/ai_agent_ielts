import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, requested } from '../test/helpers'
import { ApiError } from './errors'
import {
  archiveAdminExamVersion,
  createAdminExamVersion,
  deleteAdminMedia,
  getAdminMediaFile,
  listAdminPassages,
  listAdminQuestionGroups,
  previewAdminExamVersion,
  publishAdminExamVersion,
  updateAdminExamVersion,
  updateAdminQuestionGroup,
  uploadAdminMedia,
  validateAdminExamVersion,
} from './questionBank'

beforeEach(() => {
  document.cookie = 'XSRF-TOKEN=tok; path=/'
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
})

const ID = '01HZZZZZZZZZZZZZZZZZZZZZZZ'

describe('Sprint 7 admin API client', () => {
  it('sends list filters as query parameters (booleans as 1/0, empty values dropped)', async () => {
    const fn = mockFetch(() => ({ body: { data: [], meta: { current_page: 1, per_page: 15, total: 0, last_page: 1 } } }))
    await listAdminPassages({ skill: 'READING', module: 'BOTH', status: 'READY', latest_only: true, q: '', page: 2 })
    await listAdminQuestionGroups({ question_type: 'SHORT_ANSWER', latest_only: false })
    const [first, second] = requested(fn)
    expect(first).toContain('/api/v1/admin/passages?')
    for (const part of ['skill=READING', 'module=BOTH', 'status=READY', 'latest_only=1', 'page=2']) expect(first).toContain(part)
    expect(first).not.toContain('q=')
    expect(second).toContain('/api/v1/admin/question-groups?')
    expect(second).toContain('question_type=SHORT_ANSWER')
    expect(second).toContain('latest_only=0')
  })

  it('uploads media as multipart with the nested alt text and the CSRF header', async () => {
    const fn = mockFetch(() => ({ status: 201, body: { data: { id: ID } } }))
    const file = new File(['abc'], 'x.png', { type: 'image/png' })
    await uploadAdminMedia({ kind: 'IMAGE', file, source: 'me', confirm_original: true, alt_text: { en: 'A', vi: 'B' } })
    const init = fn.mock.calls[0][1] as RequestInit
    expect(init.method).toBe('POST')
    expect(init.body).toBeInstanceOf(FormData)
    const form = init.body as FormData
    expect(form.get('kind')).toBe('IMAGE')
    expect(form.get('confirm_original')).toBe('1')
    expect(form.get('alt_text[en]')).toBe('A')
    expect(form.get('alt_text[vi]')).toBe('B')
    expect((init.headers as Record<string, string>)['X-XSRF-TOKEN']).toBe('tok')
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined()
  })

  it('reads media bytes through the authorized endpoint with the session cookie (no public URL)', async () => {
    const fn = mockFetch(() => ({ body: { any: 'bytes' } }))
    const blob = await getAdminMediaFile(ID)
    expect(blob).toBeInstanceOf(Blob)
    expect(requested(fn)).toEqual([`/api/v1/admin/media/${ID}/file`])
    expect((fn.mock.calls[0][1] as RequestInit).credentials).toBe('include')
  })

  it('turns a failed media read into an ApiError with the envelope', async () => {
    mockFetch(() => ({ status: 403, body: { message: 'Forbidden', code: 'forbidden' } }))
    await expect(getAdminMediaFile(ID)).rejects.toMatchObject({ status: 403, code: 'forbidden' })
    await expect(getAdminMediaFile(ID)).rejects.toBeInstanceOf(ApiError)
  })

  it('exposes the reason of a media_in_use conflict', async () => {
    mockFetch(() => ({ status: 409, body: { message: 'In use', code: 'conflict', reason: 'media_in_use' } }))
    await expect(deleteAdminMedia(ID)).rejects.toMatchObject({ status: 409, reason: 'media_in_use' })
  })

  it('replaces a question group with PUT and returns data with meta.revised', async () => {
    const fn = mockFetch(() => ({ status: 201, body: { data: { id: 'NEW' }, meta: { revised: true, revised_from: ID } } }))
    const res = await updateAdminQuestionGroup(ID, {
      skill: 'READING',
      module: 'BOTH',
      question_type: 'SHORT_ANSWER',
      title: 'T',
      instruction: '',
      payload: { max_words: 2 },
      status: 'DRAFT',
      confirm_original: true,
      questions: [],
    })
    expect(res.meta?.revised).toBe(true)
    expect((fn.mock.calls[0][1] as RequestInit).method).toBe('PUT')
    expect(requested(fn)[0]).toBe(`/api/v1/admin/question-groups/${ID}`)
  })

  it('addresses versions by number: update, validate, publish, archive, create, preview', async () => {
    const fn = mockFetch((url) => ({ body: { data: url.pathname.endsWith('/validate') ? { valid: true, issues: {} } : { version: 2 } } }))
    await updateAdminExamVersion(ID, 2, { allowed_modes: ['SKILL_TEST'] })
    await validateAdminExamVersion(ID, 2)
    await publishAdminExamVersion(ID, 2)
    await archiveAdminExamVersion(ID, 2)
    await createAdminExamVersion(ID)
    await previewAdminExamVersion(ID, 2, { mode: 'SKILL_TEST', include_keys: true })
    const calls = fn.mock.calls.map(([input, init]) => [(init as RequestInit | undefined)?.method ?? 'GET', new URL(String(input)).pathname + new URL(String(input)).search])
    expect(calls.map((c) => c.join(' '))).toEqual(
      expect.arrayContaining([
        `PATCH /api/v1/admin/exam-sets/${ID}/versions/2`,
        `GET /api/v1/admin/exam-sets/${ID}/versions/2/validate`,
        `POST /api/v1/admin/exam-sets/${ID}/versions/2/publish`,
        `POST /api/v1/admin/exam-sets/${ID}/versions/2/archive`,
        `POST /api/v1/admin/exam-sets/${ID}/versions`,
        `GET /api/v1/admin/exam-sets/${ID}/versions/2/preview?mode=SKILL_TEST&include_keys=1`,
      ]),
    )
  })

  it('exposes the publish validation errors keyed by path', async () => {
    mockFetch(() => ({
      status: 422,
      body: {
        message: 'Invalid',
        code: 'validation_failed',
        reason: 'publish_validation_failed',
        errors: { 'sections.0.parts.0.items.1': ['Group has no answer key.'] },
      },
    }))
    const error = await publishAdminExamVersion(ID, 1).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).reason).toBe('publish_validation_failed')
    expect((error as ApiError).errors).toEqual({ 'sections.0.parts.0.items.1': ['Group has no answer key.'] })
  })
})
