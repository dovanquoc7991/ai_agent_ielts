import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type AnswerWrite, type SaveAnswersResult } from '../../../api'
import { AutosaveQueue, backoffMs, type QueueOptions } from './autosave'

const ok = (items: AnswerWrite[]): SaveAnswersResult => ({
  server_now: '2026-12-03T10:00:00+00:00',
  deadline_at: null,
  status: 'IN_PROGRESS',
  results: items.map((i) => ({ question_id: i.question_id, applied: true, client_seq: i.client_seq })),
})

const conflict = (reason: string) => new ApiError({ message: 'x', code: 'conflict', status: 409, reason })
const network = () => new ApiError({ message: 'offline', code: 'network_error', status: 0 })

function setup(send: QueueOptions['send']) {
  return new AutosaveQueue({ intervalMs: 3000, send })
}

describe('AutosaveQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('batches edits inside the interval into one request and keeps only the latest value per question', async () => {
    const send = vi.fn(async (items: AnswerWrite[]) => ok(items))
    const q = setup(send)
    q.set('A', { value: 'one' })
    q.set('A', { value: 'one two' })
    q.set('B', { value: 'x' })
    expect(send).not.toHaveBeenCalled()
    expect(q.getState().pending).toBe(2)
    await vi.advanceTimersByTimeAsync(3000)
    expect(send).toHaveBeenCalledTimes(1)
    const batch = send.mock.calls[0][0]
    expect(batch).toEqual([
      { question_id: 'A', client_seq: 2, value: 'one two' },
      { question_id: 'B', client_seq: 1, value: 'x' },
    ])
    expect(q.getState()).toMatchObject({ status: 'idle', pending: 0, failures: 0 })
  })

  it('starts the seq of each question above the stored one after a reload', async () => {
    const send = vi.fn(async (items: AnswerWrite[]) => ok(items))
    const q = setup(send)
    q.seed([{ question_id: 'A', client_seq: 7 }])
    q.set('A', { value: 'v' })
    await q.flush()
    expect(send.mock.calls[0][0][0].client_seq).toBe(8)
  })

  it('merges a flag and a value of one question and sends both', async () => {
    const send = vi.fn(async (items: AnswerWrite[]) => ok(items))
    const q = setup(send)
    q.set('A', { value: 'v' })
    q.set('A', { flagged: true })
    await q.flush()
    expect(send.mock.calls[0][0]).toEqual([{ question_id: 'A', client_seq: 2, value: 'v', flagged: true }])
  })

  it('sends one request at a time and keeps edits made during a request for the next batch, in order', async () => {
    let release: (() => void) | null = null
    const calls: AnswerWrite[][] = []
    const send = vi.fn(async (items: AnswerWrite[]) => {
      calls.push(items)
      if (calls.length === 1) await new Promise<void>((resolve) => (release = resolve))
      return ok(items)
    })
    const q = setup(send)
    q.set('A', { value: '1' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(q.getState().status).toBe('saving')
    q.set('A', { value: '12' })
    q.set('B', { value: 'b' })
    expect(send).toHaveBeenCalledTimes(1)
    release!()
    await vi.advanceTimersByTimeAsync(0)
    // Not sent immediately: the next batch waits for the interval.
    expect(send).toHaveBeenCalledTimes(1)
    expect(q.getState().pending).toBe(2)
    await vi.advanceTimersByTimeAsync(3000)
    expect(send).toHaveBeenCalledTimes(2)
    expect(calls[1]).toEqual([
      { question_id: 'A', client_seq: 2, value: '12' },
      { question_id: 'B', client_seq: 1, value: 'b' },
    ])
    expect(q.getState().pending).toBe(0)
  })

  it('never loses an edit on failure: retries with exponential backoff and shows the failure state', async () => {
    const send = vi
      .fn<QueueOptions['send']>()
      .mockRejectedValueOnce(network())
      .mockRejectedValueOnce(network())
      .mockImplementation(async (items) => ok(items))
    const q = setup(send)
    q.set('A', { value: 'keep me' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(q.getState()).toMatchObject({ status: 'retrying', failures: 1, lastError: 'network', pending: 1 })
    await vi.advanceTimersByTimeAsync(backoffMs(1))
    expect(send).toHaveBeenCalledTimes(2)
    expect(q.getState()).toMatchObject({ status: 'retrying', failures: 2, pending: 1 })
    await vi.advanceTimersByTimeAsync(backoffMs(2) - 1)
    expect(send).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(send).toHaveBeenCalledTimes(3)
    // The same seq is resent, so the server applies it once.
    expect(send.mock.calls.map((c) => c[0][0].client_seq)).toEqual([1, 1, 1])
    expect(q.getState()).toMatchObject({ status: 'idle', failures: 0, lastError: null, pending: 0 })
  })

  it('classes a 5xx as a server failure and caps the backoff', async () => {
    expect(backoffMs(1)).toBe(1000)
    expect(backoffMs(3)).toBe(4000)
    expect(backoffMs(20)).toBe(30_000)
    const send = vi.fn().mockRejectedValue(new ApiError({ message: 'x', code: 'server_error', status: 503 }))
    const q = setup(send)
    q.set('A', { value: 'v' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(q.getState().lastError).toBe('server')
  })

  it('retryNow skips the wait when the browser comes back online', async () => {
    const send = vi.fn<QueueOptions['send']>().mockRejectedValueOnce(network()).mockImplementation(async (i) => ok(i))
    const q = setup(send)
    q.set('A', { value: 'v' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(send).toHaveBeenCalledTimes(1)
    q.retryNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(send).toHaveBeenCalledTimes(2)
    expect(q.getState().pending).toBe(0)
  })

  it('stops on attempt_taken_over, keeps the edits and sends again after unblock', async () => {
    const send = vi.fn<QueueOptions['send']>().mockRejectedValueOnce(conflict('attempt_taken_over')).mockImplementation(async (i) => ok(i))
    const q = setup(send)
    q.set('A', { value: 'v' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(q.getState()).toMatchObject({ status: 'blocked', blocked: 'taken_over', pending: 1 })
    q.set('A', { value: 'v2' })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(send).toHaveBeenCalledTimes(1)
    q.unblock()
    await vi.advanceTimersByTimeAsync(0)
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1][0][0].value).toBe('v2')
    expect(q.getState()).toMatchObject({ status: 'idle', blocked: null, pending: 0 })
  })

  it.each([
    ['attempt_expired', 'expired'],
    ['attempt_closed', 'closed'],
  ] as const)('stops on %s', async (reason, blocked) => {
    const send = vi.fn().mockRejectedValue(conflict(reason))
    const q = setup(send)
    q.set('A', { value: 'v' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(q.getState()).toMatchObject({ status: 'blocked', blocked })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('drops only the items the server rejected as invalid (422) and keeps the rest', async () => {
    const send = vi
      .fn<QueueOptions['send']>()
      .mockRejectedValueOnce(new ApiError({ message: 'x', code: 'validation_failed', status: 422, errors: { 'answers.0.value': ['bad'] } }))
      .mockImplementation(async (i) => ok(i))
    const q = setup(send)
    q.set('A', { value: 'invalid' })
    q.set('B', { value: 'fine' })
    await q.flush()
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1][0].map((i) => i.question_id)).toEqual(['B'])
    expect(q.getState()).toMatchObject({ pending: 0, rejected: 1, failures: 0 })
  })

  it('re-sequences above a higher stored seq so the edit is not lost', async () => {
    const send = vi
      .fn<QueueOptions['send']>()
      .mockImplementationOnce(async (items) => ({ ...ok(items), results: [{ question_id: 'A', applied: false, client_seq: 10 }] }))
      .mockImplementation(async (i) => ok(i))
    const q = setup(send)
    q.set('A', { value: 'mine' })
    await q.flush()
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1][0][0]).toMatchObject({ client_seq: 11, value: 'mine' })
  })

  it('flush drains now and pendingItems exposes what a submit must carry', async () => {
    const send = vi.fn<QueueOptions['send']>().mockRejectedValue(network())
    const q = setup(send)
    q.set('A', { value: 'v' })
    expect(q.pendingItems()).toEqual([{ question_id: 'A', client_seq: 1, value: 'v' }])
    void q.flush()
    await vi.advanceTimersByTimeAsync(0)
    expect(send).toHaveBeenCalledTimes(1)
    expect(q.pendingItems()).toHaveLength(1)
  })

  it('sends a cleared answer as null', async () => {
    const send = vi.fn(async (items: AnswerWrite[]) => ok(items))
    const q = setup(send)
    q.set('A', { value: null })
    await q.flush()
    expect(send.mock.calls[0][0][0]).toEqual({ question_id: 'A', client_seq: 1, value: null })
  })
})

describe('AutosaveQueue batch size (API limit 60) and rate limiting', () => {
  it('sends at most 60 items per request and keeps going until everything is confirmed', async () => {
    const sizes: number[] = []
    const q = new AutosaveQueue({
      intervalMs: 1000,
      schedule: () => () => {},
      send: async (items) => {
        sizes.push(items.length)
        return ok(items)
      },
    })
    for (let i = 0; i < 130; i++) q.set(`Q${i}`, { value: 'x' })
    await q.flush()
    expect(sizes).toEqual([60, 60, 10])
    expect(q.getState().pending).toBe(0)
    expect(q.pendingItems()).toEqual([])
  })

  it('never hands more than 60 items to a submit request', () => {
    const q = new AutosaveQueue({ intervalMs: 1000, schedule: () => () => {}, send: async (items) => ok(items) })
    for (let i = 0; i < 70; i++) q.set(`Q${i}`, { value: 'x' })
    expect(q.pendingItems()).toHaveLength(60)
  })

  it('waits at least Retry-After after a 429 and then sends the same edit again', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const q = setup(async (items) => {
        calls++
        if (calls === 1) throw new ApiError({ message: 'slow down', code: 'rate_limited', status: 429, retryAfter: 10 })
        return ok(items)
      })
      q.set('A', { value: 'one' })
      const done = q.flush()
      await vi.advanceTimersByTimeAsync(5000)
      expect(calls).toBe(1)
      await vi.advanceTimersByTimeAsync(5500)
      await done
      expect(calls).toBe(2)
      expect(q.getState().pending).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
