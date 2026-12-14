import type { SpellItem, SpellResult, SpellSession, SpellSummary } from '../../api'

/**
 * VT-4 Spelling lab session: a pure state machine in plain TypeScript (no DOM, no React, no storage), in the same
 * style as gameMachine.ts, so it can be reused on mobile. The clock is passed in. The server is authoritative: it
 * checks every answer and scores the session; the client walks through the items, counts plays, measures
 * `response_ms`, retries a failed answer post and calls finish once.
 *
 * An item is answered once and the answer endpoint is idempotent per item (`duplicate: true`), so re-sending the
 * same request after a network failure is always safe.
 */

export interface SpellAnswerRequest {
  position: number
  answer: string
  plays: number
  response_ms: number
}

export type FinishPhase = 'idle' | 'sending' | 'done'

export interface SpellState {
  id: string
  items: SpellItem[]
  /** Index of the item on screen. */
  index: number
  /** Server results by item position. */
  results: Record<number, SpellResult>
  /** Plays started per item position (sent with the answer; max_plays is enforced here for the button only). */
  plays: Record<number, number>
  /** Positions whose transcript was shown (the answer still scores normally; the result page notes it). */
  assisted: Record<number, true>
  /** The request of the current item while it is being sent or waiting for a retry. */
  pending: { request: SpellAnswerRequest; failed: boolean } | null
  shownAt: number
  /** The server ended the session without a score (409 session_expired or status EXPIRED). */
  expired: boolean
  /** Answer refused because the daily heart allowance is exhausted; keep the unanswered item in place. */
  heartsExhausted: boolean
  finish: FinishPhase
  summary: SpellSummary | null
}

const itemOf = (s: SpellState): SpellItem | null => s.items[s.index] ?? null

/** Starts (or resumes) from a session: results of answered items are kept and play continues at the first open item. */
export function startSpellSession(session: SpellSession, now: number): SpellState {
  const results: Record<number, SpellResult> = {}
  for (const i of session.items) if (i.result) results[i.position] = i.result
  const open = session.items.findIndex((i) => !results[i.position] && !i.answered)
  return {
    id: session.id,
    items: session.items,
    index: open === -1 ? Math.max(0, session.items.length - 1) : open,
    results,
    plays: {},
    assisted: {},
    pending: null,
    shownAt: now,
    expired: session.status === 'EXPIRED',
    heartsExhausted: false,
    finish: 'idle',
    summary: null,
  }
}

export const currentItem = itemOf
export const currentResult = (s: SpellState): SpellResult | null => {
  const i = itemOf(s)
  return i ? (s.results[i.position] ?? null) : null
}
export const answeredCount = (s: SpellState): number => s.items.filter((i) => s.results[i.position] || i.answered).length
export const allAnswered = (s: SpellState): boolean => s.items.length > 0 && answeredCount(s) === s.items.length
/** True while the learner may still answer the current item. */
export const canAnswer = (s: SpellState): boolean => !s.expired && !s.heartsExhausted && !!itemOf(s) && !currentResult(s) && !s.pending
export const isLastItem = (s: SpellState): boolean => s.index >= s.items.length - 1
export const correctCount = (s: SpellState): number => Object.values(s.results).filter((r) => r.correct).length
export const playsOf = (s: SpellState): number => {
  const i = itemOf(s)
  return i ? (s.plays[i.position] ?? 0) : 0
}
export const isAssisted = (s: SpellState): boolean => {
  const i = itemOf(s)
  return !!i && !!s.assisted[i.position]
}
/** The Play button is available until `max_plays` (null = unlimited) is used up, and before the item is answered. */
export const canPlay = (s: SpellState): boolean => {
  const i = itemOf(s)
  if (!i || s.expired || currentResult(s)) return false
  return i.max_plays === null || playsOf(s) < i.max_plays
}

/** One more play of the current item has started (Play, Replay or the slow toggle all count). */
export function recordPlay(s: SpellState): SpellState {
  const i = itemOf(s)
  if (!i || !canPlay(s)) return s
  return { ...s, plays: { ...s.plays, [i.position]: playsOf(s) + 1 } }
}

/** The learner opened the transcript of the current item: it is marked as assisted. */
export function markAssisted(s: SpellState): SpellState {
  const i = itemOf(s)
  if (!i || s.assisted[i.position]) return s
  return { ...s, assisted: { ...s.assisted, [i.position]: true } }
}

/** The learner submits the current item. Returns the request to send, or null when it cannot be answered now. */
export function submitSpellAnswer(s: SpellState, answer: string, now: number): { state: SpellState; request: SpellAnswerRequest | null } {
  const item = itemOf(s)
  if (!item || !canAnswer(s)) return { state: s, request: null }
  const request: SpellAnswerRequest = {
    position: item.position,
    answer: answer.trim().slice(0, 120),
    plays: Math.min(50, playsOf(s)),
    response_ms: Math.max(0, Math.min(3_600_000, Math.round(now - s.shownAt))),
  }
  return { state: { ...s, pending: { request, failed: false } }, request }
}

/** The server checked the item (also for a duplicate: the stored result wins). */
export function answerAccepted(s: SpellState, result: SpellResult): SpellState {
  return { ...s, results: { ...s.results, [result.position]: result }, pending: s.pending?.request.position === result.position ? null : s.pending }
}

/** The post failed (network, 5xx): the same request can be sent again with {@link retryRequest}. */
export function answerFailed(s: SpellState): SpellState {
  return s.pending ? { ...s, pending: { ...s.pending, failed: true } } : s
}

/** The same request again (same answer, plays and `response_ms`), only after a failure. */
export function retryRequest(s: SpellState): { state: SpellState; request: SpellAnswerRequest | null } {
  if (!s.pending || !s.pending.failed) return { state: s, request: null }
  return { state: { ...s, pending: { ...s.pending, failed: false } }, request: s.pending.request }
}

/** 409 session_expired: no score and no XP. */
export function markExpired(s: SpellState): SpellState {
  return { ...s, expired: true, pending: null }
}

/** A refused answer is not retried; the session and unanswered item stay available for later. */
export function markHeartsExhausted(s: SpellState): SpellState {
  return { ...s, heartsExhausted: true, pending: null }
}

/** Moves on to the next item once the current one has its result. */
export function nextItem(s: SpellState, now: number): SpellState {
  if (!currentResult(s) || isLastItem(s)) return s
  return { ...s, index: s.index + 1, shownAt: now }
}

/** The learner finishes: allowed once, when every item is answered. Returns false when finish must not be called. */
export function beginFinish(s: SpellState): { state: SpellState; call: boolean } {
  if (s.expired || s.finish !== 'idle' || !allAnswered(s) || s.pending) return { state: s, call: false }
  return { state: { ...s, finish: 'sending' }, call: true }
}

export const finishSucceeded = (s: SpellState, summary: SpellSummary): SpellState => ({ ...s, finish: 'done', summary })
/** A failed finish may be tried again by the learner (the call is idempotent on the server). */
export const finishFailed = (s: SpellState): SpellState => (s.finish === 'sending' ? { ...s, finish: 'idle' } : s)
