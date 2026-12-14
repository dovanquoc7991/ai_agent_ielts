import { describe, expect, it, vi } from 'vitest'
import { ApiError, type ReviewEvent, type ReviewEventResult } from '../../api'
import { flushOutbox, newUlid, OUTBOX_KEY, ReviewOutbox, type KeyValueStore } from './reviewOutbox'

const ev = (n: number): ReviewEvent => ({ client_event_id: newUlid(1_700_000_000_000 + n, () => 0.5), user_word_id: `W${n}`, rating: 'GOOD' })
const ok = (e: ReviewEvent): ReviewEventResult => ({ client_event_id: e.client_event_id, user_word_id: e.user_word_id, ok: true, box: 2, due_on: '2026-12-10', state: 'LEARNING', leech: false, duplicate: false })

function memory(initial?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>(initial ? [[OUTBOX_KEY, initial]] : [])
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

describe('newUlid', () => {
  it('builds 26 Crockford base32 characters, time first', () => {
    const a = newUlid(1_700_000_000_000, () => 0)
    const b = newUlid(1_700_000_000_000, () => 0.999)
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/)
    expect(a.slice(0, 10)).toBe(b.slice(0, 10))
    expect(a).not.toBe(b)
    expect(newUlid(1_700_000_001_000, () => 0) > a).toBe(true)
  })
})

describe('ReviewOutbox', () => {
  it('keeps events in order and removes by id', () => {
    const store = memory()
    const box = new ReviewOutbox(store)
    const [a, b, c] = [ev(1), ev(2), ev(3)]
    box.add(a)
    box.add(b)
    box.add(c)
    expect(box.all().map((e) => e.user_word_id)).toEqual(['W1', 'W2', 'W3'])
    box.remove(new Set([b.client_event_id]))
    expect(new ReviewOutbox(store).all().map((e) => e.user_word_id)).toEqual(['W1', 'W3'])
    expect([...box.pendingWordIds()].sort()).toEqual(['W1', 'W3'])
  })

  it('survives corrupt data, missing storage and a throwing storage', () => {
    expect(new ReviewOutbox(memory('{not json')).all()).toEqual([])
    expect(new ReviewOutbox(memory(JSON.stringify([{ nope: 1 }, ev(1)]))).all()).toHaveLength(1)
    const none = new ReviewOutbox(null)
    none.add(ev(1))
    expect(none.all()).toEqual([])
    const broken = new ReviewOutbox({
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('full')
      },
    })
    expect(() => broken.add(ev(1))).not.toThrow()
    expect(broken.all()).toEqual([])
  })
})

describe('flushOutbox', () => {
  it('sends oldest first with the stored ids and empties the outbox on success', async () => {
    const box = new ReviewOutbox(memory())
    const events = [ev(1), ev(2), ev(3)]
    events.forEach((e) => box.add(e))
    const post = vi.fn(async (batch: ReviewEvent[]) => batch.map(ok))
    const out = await flushOutbox(box, post)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post.mock.calls[0][0].map((e) => e.client_event_id)).toEqual(events.map((e) => e.client_event_id))
    expect(out).toMatchObject({ remaining: 0, failed: false })
    expect(out.accepted).toHaveLength(3)
  })

  it('keeps everything on a network failure and replays the same ids next time (idempotent)', async () => {
    const box = new ReviewOutbox(memory())
    const events = [ev(1), ev(2)]
    events.forEach((e) => box.add(e))
    const failing = vi.fn(async () => {
      throw new TypeError('offline')
    })
    expect(await flushOutbox(box, failing)).toMatchObject({ remaining: 2, failed: true })
    const ids: string[] = []
    const post = async (batch: ReviewEvent[]) => {
      ids.push(...batch.map((e) => e.client_event_id))
      // The server already had the first one: a duplicate is still a success.
      return batch.map((e, i) => ({ ...ok(e), duplicate: i === 0 }) as ReviewEventResult)
    }
    expect(await flushOutbox(box, post)).toMatchObject({ remaining: 0, failed: false })
    expect(ids).toEqual(events.map((e) => e.client_event_id))
  })

  it('drops events the server rejects as unknown but keeps event_failed for a retry', async () => {
    const box = new ReviewOutbox(memory())
    const [a, b, c] = [ev(1), ev(2), ev(3)]
    ;[a, b, c].forEach((e) => box.add(e))
    const post = async (): Promise<ReviewEventResult[]> => [
      ok(a),
      { client_event_id: b.client_event_id, user_word_id: b.user_word_id, ok: false, error: { reason: 'unknown_word' } },
      { client_event_id: c.client_event_id, user_word_id: c.user_word_id, ok: false, error: { reason: 'event_failed' } },
    ]
    const out = await flushOutbox(box, post)
    expect(out).toMatchObject({ remaining: 1, failed: true })
    expect(box.all().map((e) => e.client_event_id)).toEqual([c.client_event_id])
  })

  it('settles hearts_exhausted rejections without retrying them and reports the exhausted balance', async () => {
    const box = new ReviewOutbox(memory())
    const [a, b] = [ev(1), ev(2)]
    box.add(a)
    box.add(b)
    const post = async (batch: ReviewEvent[]): Promise<ReviewEventResult[]> => [
      ok(batch[0]),
      { client_event_id: batch[1].client_event_id, user_word_id: batch[1].user_word_id, ok: false, error: { reason: 'hearts_exhausted', message: 'No hearts' } },
    ]
    const out = await flushOutbox(box, post)
    expect(out).toMatchObject({ heartsExhausted: true, remaining: 0, failed: false })
    expect(out.accepted).toHaveLength(1)
    expect(box.all()).toEqual([])
  })

  it('sends batches of at most 100 and drops a batch the server rejects as invalid (422)', async () => {
    const box = new ReviewOutbox(memory())
    for (let i = 0; i < 130; i++) box.add(ev(i))
    const sizes: number[] = []
    const post = async (batch: ReviewEvent[]) => {
      sizes.push(batch.length)
      if (sizes.length === 2) throw new ApiError({ status: 422, code: 'validation_failed', message: 'invalid', errors: {} })
      return batch.map(ok)
    }
    const out = await flushOutbox(box, post)
    expect(sizes).toEqual([100, 30])
    expect(out.remaining).toBe(0)
  })
})
