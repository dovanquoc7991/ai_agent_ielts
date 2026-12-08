import { describe, expect, it } from 'vitest'
import type { ReviewCard, ReviewEventResult } from '../../api'
import {
  checkTyped,
  currentItem,
  dropCurrent,
  flip,
  isDone,
  nextDue,
  position,
  previewDays,
  previewBox,
  rate,
  startSession,
  submitTyped,
  suggestedRating,
  summarize,
  withoutRated,
  MAX_RETRIES,
  type SessionClock,
} from './sessionMachine'

const card = (id: string, over: Partial<ReviewCard> = {}): ReviewCard => ({
  user_word_id: id,
  kind: 'bank',
  term: `term-${id}`,
  pos: 'noun',
  is_new: false,
  state: 'LEARNING',
  box: 1,
  due_on: '2026-12-08',
  leech: false,
  ipa: null,
  meaning: null,
  example: null,
  note: null,
  context_sentence: null,
  word_available: true,
  senses: [],
  ...over,
})

function makeClock() {
  let t = 1_000_000
  let n = 0
  const clock: SessionClock = { now: () => t, newId: () => `ID${++n}` }
  return { clock, tick: (ms: number) => (t += ms) }
}

describe('previews (documented Leitner constants)', () => {
  it('maps box and rating to the interval list 1, 2, 4, 8, 16 days', () => {
    expect(previewDays(0, 'GOOD')).toBe(1)
    expect(previewDays(1, 'GOOD')).toBe(2)
    expect(previewDays(2, 'GOOD')).toBe(4)
    expect(previewDays(4, 'EASY')).toBe(16)
    expect(previewDays(5, 'EASY')).toBe(16)
    expect(previewDays(3, 'AGAIN')).toBe(1)
    expect(previewBox(3, 'HARD')).toBe(3)
    expect(previewBox(0, 'HARD')).toBe(1)
    expect(previewBox(1, 'EASY')).toBe(3)
  })
})

describe('rating flow', () => {
  it('flips, rates, creates one event per card with the rating, a ULID-like id and latency', () => {
    const { clock, tick } = makeClock()
    let s = startSession([card('a'), card('b')], clock.now())
    expect(position(s)).toEqual({ n: 1, of: 2 })
    expect(flip(s).flipped).toBe(true)
    s = flip(s)
    tick(2500)
    const out = rate(s, 'GOOD', clock)
    expect(out.event).toMatchObject({ client_event_id: 'ID1', user_word_id: 'a', rating: 'GOOD', latency_ms: 2500 })
    expect(out.event?.client_reviewed_at).toBe(new Date(1_002_500).toISOString())
    s = out.state
    expect(s.flipped).toBe(false)
    expect(currentItem(s)?.card.user_word_id).toBe('b')
    expect(position(s)).toEqual({ n: 2, of: 2 })
    s = rate(flip(s), 'EASY', clock).state
    expect(isDone(s)).toBe(true)
    expect(summarize(s)).toMatchObject({ reviewed: 2, accuracy: 1 })
  })

  it('re-queues AGAIN a few cards later, practice passes create no events, and gives up after MAX_RETRIES', () => {
    const { clock } = makeClock()
    let s = startSession(['a', 'b', 'c', 'd', 'e'].map((id) => card(id)), clock.now())
    const first = rate(s, 'AGAIN', clock)
    expect(first.event?.rating).toBe('AGAIN')
    s = first.state
    expect(s.queue.map((q) => q.card.user_word_id)).toEqual(['b', 'c', 'd', 'a', 'e'])
    expect(s.queue[3]).toMatchObject({ retry: 1, card: { box: 1 } })
    expect(s.finished).toBe(0)
    // Walk to the retry of "a": b, c, d are rated GOOD.
    for (let i = 0; i < 3; i++) s = rate(s, 'GOOD', clock).state
    expect(currentItem(s)?.retry).toBe(1)
    const again = rate(s, 'AGAIN', clock)
    expect(again.event).toBeNull()
    s = again.state
    expect(s.queue.map((q) => q.card.user_word_id)).toEqual(['e', 'a'])
    expect(currentItem(s)?.card.user_word_id).toBe('e')
    s = rate(s, 'GOOD', clock).state
    // Second retry pass of a: AGAIN again until the cap, then it leaves.
    for (let i = 0; i < MAX_RETRIES; i++) s = rate(s, 'AGAIN', clock).state
    expect(isDone(s)).toBe(true)
    const sum = summarize(s)
    expect(sum.reviewed).toBe(5)
    expect(sum.ratings).toEqual({ AGAIN: 1, HARD: 0, GOOD: 4, EASY: 0 })
    expect(sum.accuracy).toBeCloseTo(0.8)
  })

  it('re-queues at the end when fewer than the gap remain, and a practice GOOD finishes the card', () => {
    const { clock } = makeClock()
    let s = startSession([card('a'), card('b')], clock.now())
    s = rate(s, 'AGAIN', clock).state
    expect(s.queue.map((q) => q.card.user_word_id)).toEqual(['b', 'a'])
    s = rate(s, 'HARD', clock).state
    s = rate(s, 'GOOD', clock).state
    expect(isDone(s)).toBe(true)
    expect(summarize(s).reviewed).toBe(2)
  })

  it('has no accuracy and no event for an empty session', () => {
    const { clock } = makeClock()
    const s = startSession([], clock.now())
    expect(isDone(s)).toBe(true)
    expect(rate(s, 'GOOD', clock)).toEqual({ state: s, event: null })
    expect(summarize(s).accuracy).toBeNull()
  })

  it('drops a suspended card without an event and shrinks the total', () => {
    const { clock } = makeClock()
    const s = dropCurrent(startSession([card('a'), card('b')], clock.now()), clock.now())
    expect(s.total).toBe(1)
    expect(currentItem(s)?.card.user_word_id).toBe('b')
    expect(position(s)).toEqual({ n: 1, of: 1 })
  })
})

describe('typing recall', () => {
  it('compares ignoring case and spaces, allows one letter off as almost', () => {
    expect(checkTyped('  Climate  Change ', 'climate change')).toBe('correct')
    expect(checkTyped('curiculum', 'curriculum')).toBe('almost')
    expect(checkTyped('curriculumm', 'curriculum')).toBe('almost')
    expect(checkTyped('curriculm', 'curriculum')).toBe('almost')
    expect(checkTyped('curricular', 'curriculum')).toBe('incorrect')
    expect(checkTyped('', 'abate')).toBe('incorrect')
    expect(checkTyped('ab', 'at')).toBe('incorrect')
    expect(checkTyped('cat', 'cut')).toBe('incorrect') // short words have no near-miss
  })

  it('shows the answer on submit and only suggests a rating', () => {
    const { clock } = makeClock()
    let s = startSession([card('a', { term: 'abate' })], clock.now())
    s = submitTyped(s, 'abbate')
    expect(s.flipped).toBe(true)
    expect(s.typed).toEqual({ input: 'abbate', result: 'almost' })
    expect(suggestedRating('almost')).toBe('HARD')
    expect(suggestedRating('correct')).toBe('GOOD')
    expect(suggestedRating('incorrect')).toBe('AGAIN')
    expect(submitTyped(s, 'other')).toBe(s)
    // Nothing was created yet: the learner confirms with a rating.
    expect(rate(s, 'EASY', clock).event?.rating).toBe('EASY')
  })
})

describe('helpers', () => {
  it('finds the earliest due date among accepted results and hides rated cards', () => {
    const ok = (d: string): ReviewEventResult => ({ client_event_id: d, user_word_id: 'x', ok: true, box: 1, due_on: d, state: 'LEARNING', leech: false, duplicate: false })
    const bad: ReviewEventResult = { client_event_id: 'z', user_word_id: 'x', ok: false, error: { reason: 'event_failed' } }
    expect(nextDue([ok('2026-12-10'), bad, ok('2026-12-09')])).toBe('2026-12-09')
    expect(nextDue([bad])).toBeNull()
    expect(withoutRated([card('a'), card('b')], new Set(['a'])).map((c) => c.user_word_id)).toEqual(['b'])
  })
})
