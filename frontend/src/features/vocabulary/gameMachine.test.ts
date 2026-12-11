import { describe, expect, it } from 'vitest'
import type { GameRound, GameSession, GameSummary, RoundResult } from '../../api'
import {
  allAnswered,
  answerAccepted,
  answerFailed,
  answeredCount,
  beginFinish,
  canAnswer,
  correctCount,
  currentResult,
  currentRound,
  finishFailed,
  finishSucceeded,
  markExpired,
  markHeartsExhausted,
  matchComplete,
  nextRound,
  pairedLeft,
  pickLeft,
  pickRight,
  retryRequest,
  startGameSession,
  startMatch,
  submitAnswer,
} from './gameMachine'

const choice = (position: number, over: Partial<GameRound> = {}): GameRound =>
  ({ position, kind: 'CHOICE', direction: 'WORD_TO_MEANING', prompt: `word${position}`, pos: 'noun', options: ['a', 'b', 'c', 'd'], answered: false, ...over }) as GameRound

const session = (rounds: GameRound[], over: Partial<GameSession> = {}): GameSession => ({
  id: 'G1',
  game: 'MULTIPLE_CHOICE',
  difficulty: 'NORMAL',
  source_kind: 'MY_WORDS',
  source_ref: null,
  status: 'ACTIVE',
  round_count: rounds.length,
  started_at: '2026-12-08T10:00:00Z',
  expires_at: '2026-12-08T11:00:00Z',
  finished_at: null,
  rounds,
  ...over,
})

const result = (position: number, correct = true): RoundResult => ({
  position,
  correct,
  correct_answer: { index: 1, text: 'b' },
  explanation: null,
  pairs_correct: null,
  duplicate: false,
})

const summary = { id: 'G1', xp_awarded: 7 } as GameSummary

describe('starting and resuming', () => {
  it('starts on the first round with nothing answered', () => {
    const s = startGameSession(session([choice(1), choice(2)]), 1000)
    expect(s.index).toBe(0)
    expect(currentRound(s)?.position).toBe(1)
    expect(canAnswer(s)).toBe(true)
    expect(answeredCount(s)).toBe(0)
    expect(s.finish).toBe('idle')
  })

  it('resumes at the first open round and keeps the stored results', () => {
    const r1 = choice(1, { answered: true, result: result(1) })
    const s = startGameSession(session([r1, choice(2), choice(3)]), 1000)
    expect(s.index).toBe(1)
    expect(s.results[1]).toEqual(result(1))
    expect(correctCount(s)).toBe(1)
  })

  it('opens on the last round when everything was answered, and marks an abandoned session as expired', () => {
    const all = [choice(1, { answered: true, result: result(1) }), choice(2, { answered: true, result: result(2, false) })]
    const s = startGameSession(session(all), 0)
    expect(s.index).toBe(1)
    expect(allAnswered(s)).toBe(true)
    expect(startGameSession(session([choice(1)], { status: 'ABANDONED' }), 0).expired).toBe(true)
  })

  it('keeps the unanswered round in place and blocks retries when hearts are exhausted', () => {
    const s0 = startGameSession(session([choice(1), choice(2)]), 0)
    const pending = submitAnswer(s0, 1, 100).state
    const blocked = markHeartsExhausted(pending)
    expect(blocked.pending).toBeNull()
    expect(blocked.heartsExhausted).toBe(true)
    expect(currentRound(blocked)?.position).toBe(1)
    expect(canAnswer(blocked)).toBe(false)
    expect(retryRequest(blocked).request).toBeNull()
  })
})

describe('answering with an injected clock', () => {
  it('builds the request with response_ms from the clock and blocks a second answer while pending', () => {
    const s0 = startGameSession(session([choice(1), choice(2)]), 1_000)
    const { state, request } = submitAnswer(s0, 2, 3_250)
    expect(request).toEqual({ position: 1, response: 2, response_ms: 2250 })
    expect(canAnswer(state)).toBe(false)
    expect(submitAnswer(state, 1, 4_000).request).toBeNull()
  })

  it('caps response_ms and never goes negative', () => {
    const s0 = startGameSession(session([choice(1)]), 10_000)
    expect(submitAnswer(s0, 0, 5_000).request?.response_ms).toBe(0)
    expect(submitAnswer(s0, 0, 10_000 + 9_000_000).request?.response_ms).toBe(3_600_000)
  })

  it('stores the graded result, then moves on and restarts the timer', () => {
    const s0 = startGameSession(session([choice(1), choice(2)]), 0)
    const { state } = submitAnswer(s0, 1, 500)
    const s1 = answerAccepted(state, result(1))
    expect(s1.pending).toBeNull()
    expect(currentResult(s1)?.correct).toBe(true)
    expect(canAnswer(s1)).toBe(false)
    const s2 = nextRound(s1, 9_000)
    expect(s2.index).toBe(1)
    expect(s2.shownAt).toBe(9_000)
    expect(submitAnswer(s2, 0, 9_400).request?.response_ms).toBe(400)
  })

  it('does not move on before the round is graded and not past the last round', () => {
    const s0 = startGameSession(session([choice(1), choice(2)]), 0)
    expect(nextRound(s0, 1)).toBe(s0)
    const last = nextRound(answerAccepted(s0, result(1)), 1)
    expect(nextRound(answerAccepted(last, result(2)), 2).index).toBe(1)
  })
})

describe('retrying a failed post', () => {
  it('re-sends the same request (same response and response_ms) only after a failure', () => {
    const s0 = startGameSession(session([choice(1)]), 0)
    const { state, request } = submitAnswer(s0, 3, 700)
    expect(retryRequest(state).request).toBeNull()
    const failed = answerFailed(state)
    expect(failed.pending?.failed).toBe(true)
    expect(canAnswer(failed)).toBe(false)
    const again = retryRequest(failed)
    expect(again.request).toEqual(request)
    expect(again.state.pending?.failed).toBe(false)
    // The server answers a repeated request with the stored result (duplicate), which is accepted like any other.
    const done = answerAccepted(again.state, { ...result(1), duplicate: true })
    expect(done.pending).toBeNull()
    expect(done.results[1].duplicate).toBe(true)
  })
})

describe('expiry', () => {
  it('stops answering and finishing once the session expired', () => {
    const s0 = startGameSession(session([choice(1)]), 0)
    const { state } = submitAnswer(s0, 0, 1)
    const e = markExpired(state)
    expect(e.expired).toBe(true)
    expect(e.pending).toBeNull()
    expect(canAnswer(e)).toBe(false)
    expect(submitAnswer(e, 0, 5).request).toBeNull()
    expect(beginFinish(answerAccepted(e, result(1))).call).toBe(false)
  })
})

describe('finishing once', () => {
  const answeredAll = () => {
    let s = startGameSession(session([choice(1), choice(2)]), 0)
    s = answerAccepted(submitAnswer(s, 0, 1).state, result(1))
    s = nextRound(s, 2)
    return answerAccepted(submitAnswer(s, 0, 3).state, result(2))
  }

  it('does not finish before every round is answered', () => {
    const s0 = startGameSession(session([choice(1), choice(2)]), 0)
    expect(beginFinish(answerAccepted(s0, result(1))).call).toBe(false)
  })

  it('allows exactly one call, a retry after a failure, and nothing after success', () => {
    const first = beginFinish(answeredAll())
    expect(first.call).toBe(true)
    expect(first.state.finish).toBe('sending')
    expect(beginFinish(first.state).call).toBe(false)
    const failed = finishFailed(first.state)
    expect(failed.finish).toBe('idle')
    const second = beginFinish(failed)
    expect(second.call).toBe(true)
    const done = finishSucceeded(second.state, summary)
    expect(done.finish).toBe('done')
    expect(done.summary).toBe(summary)
    expect(beginFinish(done).call).toBe(false)
    expect(finishFailed(done)).toBe(done)
  })

  it('does not finish while an answer is still being sent', () => {
    const s0 = startGameSession(session([choice(1)]), 0)
    const { state } = submitAnswer(s0, 0, 1)
    expect(beginFinish(state).call).toBe(false)
  })
})

describe('match board selection', () => {
  it('pairs a selected left tile with a right tile, in the order of the left tiles', () => {
    let m = startMatch(6)
    m = pickLeft(m, 0)
    m = pickRight(m, 3)
    m = pickLeft(m, 2)
    m = pickRight(m, 0)
    expect(m.pairs).toEqual([3, null, 0, null, null, null])
    expect(m.left).toBeNull()
    expect(pairedLeft(m, 3)).toBe(0)
    expect(matchComplete(m)).toBe(false)
  })

  it('produces the 6-index response once complete', () => {
    let m = startMatch(6)
    const order = [5, 4, 3, 2, 1, 0]
    order.forEach((right, left) => {
      m = pickRight(pickLeft(m, left), right)
    })
    expect(matchComplete(m)).toBe(true)
    if (matchComplete(m)) expect(m.pairs).toEqual([5, 4, 3, 2, 1, 0])
  })

  it('a right tile taken by another term moves to the new term', () => {
    let m = pickRight(pickLeft(startMatch(6), 0), 2)
    m = pickRight(pickLeft(m, 1), 2)
    expect(m.pairs).toEqual([null, 2, null, null, null, null])
  })

  it('selecting a paired term again takes its pair back; selecting a selected term unselects it', () => {
    let m = pickRight(pickLeft(startMatch(6), 0), 4)
    m = pickLeft(m, 0)
    expect(m.pairs[0]).toBeNull()
    expect(m.left).toBe(0)
    m = pickLeft(m, 0)
    expect(m.left).toBeNull()
  })

  it('choosing a paired meaning without a selected term frees it, and an unpaired one does nothing', () => {
    const m = pickRight(pickLeft(startMatch(6), 1), 5)
    expect(pickRight(m, 5).pairs[1]).toBeNull()
    expect(pickRight(m, 0)).toBe(m)
  })
})
