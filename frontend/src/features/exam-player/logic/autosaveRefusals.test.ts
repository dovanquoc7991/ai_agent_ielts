import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type AnswerWrite, type SaveAnswersResult } from '../../../api'
import { AutosaveQueue } from './autosave'

const ok = (items: AnswerWrite[]): SaveAnswersResult => ({
  server_now: '2026-12-03T10:00:00+00:00',
  deadline_at: null,
  status: 'IN_PROGRESS',
  results: items.map((i) => ({ question_id: i.question_id, applied: true, client_seq: i.client_seq })),
})
const refuse = (status: number, errors?: Record<string, string[]>, reason?: string) =>
  new ApiError({ message: 'x', code: 'x', status, errors, reason })

describe('AutosaveQueue refusals (what is retried and what is not)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([400, 401, 403, 404, 410, 419])('stops on a %i and keeps the edit queued (retrying cannot help)', async (status) => {
    const send = vi.fn(async (): Promise<SaveAnswersResult> => {
      throw refuse(status)
    })
    const q = new AutosaveQueue({ intervalMs: 1000, send })
    q.set('A', { value: 'one' })
    await q.flush()
    expect(send).toHaveBeenCalledTimes(1)
    expect(q.getState()).toMatchObject({ status: 'blocked', blocked: 'rejected', pending: 1 })
  })

  it('stops on a 409 it does not know', async () => {
    const q = new AutosaveQueue({
      intervalMs: 1000,
      send: async () => {
        throw refuse(409, undefined, 'something_new')
      },
    })
    q.set('A', { value: 'one' })
    await q.flush()
    expect(q.getState()).toMatchObject({ blocked: 'rejected', pending: 1 })
  })

  it.each([408, 429, 500, 502, 503, 0])('keeps retrying a %i with backoff', async (status) => {
    let calls = 0
    const q = new AutosaveQueue({
      intervalMs: 1000,
      send: async (items) => {
        calls++
        if (calls === 1) throw refuse(status)
        return ok(items)
      },
    })
    q.set('A', { value: 'one' })
    const done = q.flush()
    await vi.advanceTimersByTimeAsync(1500)
    await done
    expect(calls).toBe(2)
    expect(q.getState()).toMatchObject({ pending: 0, blocked: null })
  })

  it('does not drop a batch on a 422 that is not about an item (client_id, last_position): it blocks instead', async () => {
    const send = vi.fn(async (): Promise<SaveAnswersResult> => {
      throw refuse(422, { client_id: ['bad'] })
    })
    const q = new AutosaveQueue({ intervalMs: 1000, send })
    q.set('A', { value: 'one' })
    q.set('B', { value: 'two' })
    await q.flush()
    expect(send).toHaveBeenCalledTimes(1)
    expect(q.getState()).toMatchObject({ blocked: 'rejected', pending: 2, rejected: 0 })
  })

  it('blocks when a 422 mixes item errors with other errors, dropping nothing', async () => {
    const q = new AutosaveQueue({
      intervalMs: 1000,
      send: async () => {
        throw refuse(422, { 'answers.0.value': ['bad'], last_position: ['bad'] })
      },
    })
    q.set('A', { value: 'one' })
    await q.flush()
    expect(q.getState()).toMatchObject({ blocked: 'rejected', pending: 1, rejected: 0 })
  })

  it('a 422 with an empty error map does not drop anything either', async () => {
    const q = new AutosaveQueue({
      intervalMs: 1000,
      send: async () => {
        throw refuse(422)
      },
    })
    q.set('A', { value: 'one' })
    await q.flush()
    expect(q.getState()).toMatchObject({ blocked: 'rejected', pending: 1 })
  })
})

describe('AutosaveQueue lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('clear() forgets queued edits and cancels the pending send', async () => {
    const send = vi.fn(async (items: AnswerWrite[]) => ok(items))
    const q = new AutosaveQueue({ intervalMs: 1000, send })
    q.set('A', { value: 'one' })
    expect(q.getState().pending).toBe(1)
    q.clear()
    expect(q.getState().pending).toBe(0)
    await vi.advanceTimersByTimeAsync(5000)
    expect(send).not.toHaveBeenCalled()
  })

  it('release() sends what is queued and then stops retrying for good, even while the network is down', async () => {
    let calls = 0
    const q = new AutosaveQueue({
      intervalMs: 1000,
      send: async () => {
        calls++
        throw refuse(0)
      },
    })
    q.set('A', { value: 'one' })
    q.release(3000)
    await vi.advanceTimersByTimeAsync(2500)
    const during = calls
    expect(during).toBeGreaterThanOrEqual(1)
    await vi.advanceTimersByTimeAsync(60_000)
    // After the release window the backoff loop is over: no further requests.
    const after = calls
    await vi.advanceTimersByTimeAsync(60_000)
    expect(calls).toBe(after)
  })

  it('activate() cancels a scheduled dispose (an effect that re-runs keeps the queue alive)', async () => {
    const send = vi.fn(async (items: AnswerWrite[]) => ok(items))
    const q = new AutosaveQueue({ intervalMs: 1000, send })
    q.release(3000)
    q.activate()
    await vi.advanceTimersByTimeAsync(5000)
    q.set('A', { value: 'one' })
    await vi.advanceTimersByTimeAsync(1500)
    expect(send).toHaveBeenCalledTimes(1)
    expect(q.getState().pending).toBe(0)
  })
})
