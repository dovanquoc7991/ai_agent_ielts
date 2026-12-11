import type { GameAnswerResponse, GameRound, GameSession, GameSummary, RoundResult } from '../../api'

/**
 * VT-3 game session: a pure state machine in plain TypeScript (no DOM, no React, no storage), in the same style
 * as sessionMachine.ts, so it can be reused on mobile. The clock is passed in. The server is authoritative: it
 * grades every round and scores the session; the client only walks through the rounds, measures `response_ms`,
 * retries a failed answer post and calls finish once.
 *
 * Every round can be answered once and the answer endpoint is idempotent per round (`duplicate: true`), so
 * retrying the same request after a network failure is always safe.
 */

export interface AnswerRequest {
  position: number
  response: GameAnswerResponse
  response_ms: number
}

export type FinishPhase = 'idle' | 'sending' | 'done'

export interface GameState {
  id: string
  rounds: GameRound[]
  /** Index of the round on screen. */
  index: number
  /** Server results by round position. */
  results: Record<number, RoundResult>
  /** The request of the current round while it is being sent or waiting for a retry. */
  pending: { request: AnswerRequest; failed: boolean } | null
  shownAt: number
  /** The server ended the session without a score (409 session_expired or status ABANDONED). */
  expired: boolean
  /** Answer refused because the daily heart allowance is exhausted; keep the unanswered round in place. */
  heartsExhausted: boolean
  finish: FinishPhase
  summary: GameSummary | null
}

const roundOf = (s: GameState): GameRound | null => s.rounds[s.index] ?? null

/** Starts (or resumes) from a session: results of answered rounds are kept and play continues at the first open round. */
export function startGameSession(session: GameSession, now: number): GameState {
  const results: Record<number, RoundResult> = {}
  for (const r of session.rounds) if (r.result) results[r.position] = r.result
  const open = session.rounds.findIndex((r) => !results[r.position] && !r.answered)
  return {
    id: session.id,
    rounds: session.rounds,
    index: open === -1 ? Math.max(0, session.rounds.length - 1) : open,
    results,
    pending: null,
    shownAt: now,
    expired: session.status === 'ABANDONED',
    heartsExhausted: false,
    finish: 'idle',
    summary: null,
  }
}

export const currentRound = roundOf
export const currentResult = (s: GameState): RoundResult | null => {
  const r = roundOf(s)
  return r ? (s.results[r.position] ?? null) : null
}
export const answeredCount = (s: GameState): number => s.rounds.filter((r) => s.results[r.position] || r.answered).length
export const allAnswered = (s: GameState): boolean => s.rounds.length > 0 && answeredCount(s) === s.rounds.length
/** True while the learner may still choose an answer for the current round. */
export const canAnswer = (s: GameState): boolean => !s.expired && !s.heartsExhausted && !!roundOf(s) && !currentResult(s) && !s.pending
export const isLastRound = (s: GameState): boolean => s.index >= s.rounds.length - 1
export const correctCount = (s: GameState): number => Object.values(s.results).filter((r) => r.correct).length

/** The learner answers the current round. Returns the request to send, or null when it cannot be answered now. */
export function submitAnswer(s: GameState, response: GameAnswerResponse, now: number): { state: GameState; request: AnswerRequest | null } {
  const round = roundOf(s)
  if (!round || !canAnswer(s)) return { state: s, request: null }
  const request: AnswerRequest = {
    position: round.position,
    response,
    response_ms: Math.max(0, Math.min(3_600_000, Math.round(now - s.shownAt))),
  }
  return { state: { ...s, pending: { request, failed: false } }, request }
}

/** The server graded the round (also for a duplicate: the stored result wins). */
export function answerAccepted(s: GameState, result: RoundResult): GameState {
  return { ...s, results: { ...s.results, [result.position]: result }, pending: s.pending?.request.position === result.position ? null : s.pending }
}

/** The post failed (network, 5xx): the same request can be sent again with {@link retryRequest}. */
export function answerFailed(s: GameState): GameState {
  return s.pending ? { ...s, pending: { ...s.pending, failed: true } } : s
}

/** The same request again (same response, same `response_ms`), only after a failure. */
export function retryRequest(s: GameState): { state: GameState; request: AnswerRequest | null } {
  if (!s.pending || !s.pending.failed) return { state: s, request: null }
  return { state: { ...s, pending: { ...s.pending, failed: false } }, request: s.pending.request }
}

/** 409 session_expired: no score and no XP. */
export function markExpired(s: GameState): GameState {
  return { ...s, expired: true, pending: null }
}

/** A refused answer is not retried; the session and unanswered round stay available for later. */
export function markHeartsExhausted(s: GameState): GameState {
  return { ...s, heartsExhausted: true, pending: null }
}

/** Moves on to the next round once the current one has its result. */
export function nextRound(s: GameState, now: number): GameState {
  if (!currentResult(s) || isLastRound(s)) return s
  return { ...s, index: s.index + 1, shownAt: now }
}

/** The learner finishes: allowed once, when every round is answered. Returns false when finish must not be called. */
export function beginFinish(s: GameState): { state: GameState; call: boolean } {
  if (s.expired || s.finish !== 'idle' || !allAnswered(s) || s.pending) return { state: s, call: false }
  return { state: { ...s, finish: 'sending' }, call: true }
}

export const finishSucceeded = (s: GameState, summary: GameSummary): GameState => ({ ...s, finish: 'done', summary })
/** A failed finish may be tried again by the learner (the call is idempotent on the server). */
export const finishFailed = (s: GameState): GameState => (s.finish === 'sending' ? { ...s, finish: 'idle' } : s)

/* ---------- Match board selection ---------- */

export interface MatchSelection {
  /** For each left tile (by index) the chosen right tile, or null. This is exactly the `response` list of the API. */
  pairs: (number | null)[]
  /** The left tile waiting for its meaning. */
  left: number | null
}

export const startMatch = (size: number): MatchSelection => ({ pairs: Array.from({ length: size }, () => null), left: null })

/** Selecting a left term again unselects it; selecting a paired left term takes its pair back first. */
export function pickLeft(m: MatchSelection, i: number): MatchSelection {
  if (m.left === i) return { ...m, left: null }
  const pairs = m.pairs.slice()
  pairs[i] = null
  return { pairs, left: i }
}

/** A meaning chosen while a term is selected pairs them; a meaning that was paired to another term moves. */
export function pickRight(m: MatchSelection, j: number): MatchSelection {
  if (m.left === null) {
    // Choosing an already paired meaning without a selected term frees it.
    const owner = m.pairs.indexOf(j)
    if (owner === -1) return m
    const pairs = m.pairs.slice()
    pairs[owner] = null
    return { ...m, pairs }
  }
  const pairs = m.pairs.map((p) => (p === j ? null : p))
  pairs[m.left] = j
  return { pairs, left: null }
}

export const matchComplete = (m: MatchSelection): m is MatchSelection & { pairs: number[] } => m.pairs.every((p) => p !== null)
export const pairedLeft = (m: MatchSelection, right: number): number => m.pairs.indexOf(right)
