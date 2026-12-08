import type { ReviewCard, ReviewEvent, ReviewEventResult, ReviewRating } from '../../api'

/**
 * VT-2 review session: a pure state machine in plain TypeScript (no DOM, no React, no storage), so it can be reused
 * on mobile. The clock and the id generator are passed in. The server stays authoritative for the schedule: the
 * client only orders the cards of one session and builds the events to send.
 */

/** Documented Leitner intervals (days per box 1..5), used ONLY for the "next review" preview. The server's answer corrects it. */
export const PREVIEW_INTERVAL_DAYS = [1, 2, 4, 8, 16] as const
/** An AGAIN card comes back this many cards later in the same session (architecture 2.2, client only). */
export const REQUEUE_GAP = 3
/** Passes after the first one; practice only, never sent to the server. */
export const MAX_RETRIES = 2

export type TypedResult = 'correct' | 'almost' | 'incorrect'

export interface QueueItem {
  card: ReviewCard
  /** 0 on the first pass; later passes are practice and do not create events. */
  retry: number
}

export interface SessionState {
  queue: QueueItem[]
  flipped: boolean
  /** Typing recall: the learner's answer and its check, once submitted. */
  typed: { input: string; result: TypedResult } | null
  total: number
  finished: number
  /** Events created (first passes only) per rating. */
  ratings: Record<ReviewRating, number>
  shownAt: number
}

export interface SessionClock {
  now: () => number
  newId: () => string
}

const ZERO_RATINGS: Record<ReviewRating, number> = { AGAIN: 0, HARD: 0, GOOD: 0, EASY: 0 }

export function startSession(cards: ReviewCard[], now: number): SessionState {
  return {
    queue: cards.map((card) => ({ card, retry: 0 })),
    flipped: false,
    typed: null,
    total: cards.length,
    finished: 0,
    ratings: { ...ZERO_RATINGS },
    shownAt: now,
  }
}

export const currentItem = (s: SessionState): QueueItem | null => s.queue[0] ?? null
export const isDone = (s: SessionState): boolean => s.queue.length === 0

/** "Card n of m": the position of the card on screen among the distinct cards of the session. */
export function position(s: SessionState): { n: number; of: number } {
  return { n: Math.min(s.finished + 1, s.total), of: s.total }
}

export function flip(s: SessionState): SessionState {
  return s.flipped || isDone(s) ? s : { ...s, flipped: true }
}

/** The box after a rating, as documented in the API contract (preview only). */
export function previewBox(box: number, rating: ReviewRating): number {
  const b = Math.max(0, Math.min(5, box))
  switch (rating) {
    case 'AGAIN':
      return 1
    case 'HARD':
      return Math.max(b, 1)
    case 'GOOD':
      return Math.min(b + 1, 5)
    case 'EASY':
      return Math.min(b + 2, 5)
  }
}

/** Days until the next review if the card were rated now. */
export function previewDays(box: number, rating: ReviewRating): number {
  return PREVIEW_INTERVAL_DAYS[previewBox(box, rating) - 1]
}

/** Spaces and case are ignored; one wrong, missing or extra letter (terms of 4+ letters) is "almost". */
export function checkTyped(input: string, term: string): TypedResult {
  const norm = (v: string) => v.normalize('NFC').toLowerCase().replace(/\s+/g, '')
  const a = norm(input)
  const b = norm(term)
  if (a === '') return 'incorrect'
  if (a === b) return 'correct'
  return b.length >= 4 && editDistanceAtMostOne(a, b) ? 'almost' : 'incorrect'
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1)
  return a.length < b.length ? a.slice(i) === b.slice(i + 1) : a.slice(i + 1) === b.slice(i)
}

/** The rating offered after a typed check; the learner still confirms it. */
export function suggestedRating(result: TypedResult): ReviewRating {
  return result === 'correct' ? 'GOOD' : result === 'almost' ? 'HARD' : 'AGAIN'
}

export function submitTyped(s: SessionState, input: string): SessionState {
  const item = currentItem(s)
  if (!item || s.typed) return s
  return { ...s, flipped: true, typed: { input, result: checkTyped(input, item.card.term) } }
}

function advance(s: SessionState, queue: QueueItem[], finishedDelta: number, now: number, ratings = s.ratings): SessionState {
  return { ...s, queue, finished: s.finished + finishedDelta, ratings, flipped: false, typed: null, shownAt: now }
}

/**
 * Rates the current card. The first pass creates the event to send (null on a practice pass). AGAIN puts the card back
 * a few cards later (with its local box set to 1) until MAX_RETRIES is reached.
 */
export function rate(s: SessionState, rating: ReviewRating, clock: SessionClock): { state: SessionState; event: ReviewEvent | null } {
  const item = currentItem(s)
  if (!item) return { state: s, event: null }
  const at = clock.now()
  const rest = s.queue.slice(1)
  let event: ReviewEvent | null = null
  let ratings = s.ratings
  if (item.retry === 0) {
    event = {
      client_event_id: clock.newId(),
      user_word_id: item.card.user_word_id,
      rating,
      client_reviewed_at: new Date(at).toISOString(),
      latency_ms: Math.max(0, Math.min(3_600_000, Math.round(at - s.shownAt))),
    }
    ratings = { ...s.ratings, [rating]: s.ratings[rating] + 1 }
  }
  if (rating === 'AGAIN' && item.retry < MAX_RETRIES) {
    const again: QueueItem = { card: { ...item.card, box: 1 }, retry: item.retry + 1 }
    const queue = [...rest]
    queue.splice(Math.min(REQUEUE_GAP, queue.length), 0, again)
    return { state: advance(s, queue, 0, at, ratings), event }
  }
  return { state: advance(s, rest, 1, at, ratings), event }
}

/** Takes the current card out without an event (suspended from the session). It no longer counts in "n of m". */
export function dropCurrent(s: SessionState, now: number): SessionState {
  if (!currentItem(s)) return s
  const next = advance(s, s.queue.slice(1), 0, now)
  return { ...next, total: Math.max(0, next.total - 1) }
}

/** Marks the current card as no longer difficult in the session (the server clears it with the PATCH). */
export function clearLeechFlag(s: SessionState): SessionState {
  const item = currentItem(s)
  if (!item) return s
  return { ...s, queue: [{ ...item, card: { ...item.card, leech: false } }, ...s.queue.slice(1)] }
}

export interface SessionSummary {
  /** Distinct cards finished. */
  reviewed: number
  ratings: Record<ReviewRating, number>
  /** (GOOD + EASY) / ratings; null without ratings. */
  accuracy: number | null
}

export function summarize(s: SessionState): SessionSummary {
  const events = s.ratings.AGAIN + s.ratings.HARD + s.ratings.GOOD + s.ratings.EASY
  return {
    reviewed: s.finished,
    ratings: s.ratings,
    accuracy: events === 0 ? null : (s.ratings.GOOD + s.ratings.EASY) / events,
  }
}

/** The earliest `due_on` among accepted results (YYYY-MM-DD strings sort as dates). */
export function nextDue(results: ReviewEventResult[]): string | null {
  const dates = results.flatMap((r) => (r.ok ? [r.due_on] : []))
  return dates.length === 0 ? null : dates.reduce((a, b) => (a < b ? a : b))
}

/** Cards of the queue that have an unsent (or just rated) event are not shown again after a refresh. */
export function withoutRated<T extends { user_word_id: string }>(cards: T[], ratedIds: ReadonlySet<string>): T[] {
  return cards.filter((c) => !ratedIds.has(c.user_word_id))
}
