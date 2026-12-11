import { describe, expect, it } from 'vitest'
import type { SpellItem, SpellResult, SpellSession, SpellSummary } from '../../api'
import {
  allAnswered,
  answerAccepted,
  answerFailed,
  answeredCount,
  beginFinish,
  canAnswer,
  canPlay,
  currentItem,
  finishFailed,
  finishSucceeded,
  isAssisted,
  markAssisted,
  markExpired,
  markHeartsExhausted,
  nextItem,
  playsOf,
  recordPlay,
  retryRequest,
  startSpellSession,
  submitSpellAnswer,
} from './spellMachine'

const item = (position: number, over: Partial<SpellItem> = {}): SpellItem => ({
  position,
  category: 'PHONE',
  label: 'Phone number',
  input_hint: 'digits',
  max_plays: null,
  script: { v: 1, locale: 'en-GB', tokens: [] },
  utterances: [{ text: 'oh', pause_ms: 100 }],
  answered: false,
  ...over,
})
const session = (items: SpellItem[], over: Partial<SpellSession> = {}): SpellSession => ({
  id: 'S1',
  mode: 'TRAINING',
  category: 'PHONE',
  level: 2,
  accent: 'en-GB',
  status: 'ACTIVE',
  item_count: items.length,
  correct_count: null,
  score_pct: null,
  audio: { kind: 'synth' },
  started_at: '',
  expires_at: '',
  submitted_at: null,
  items,
  ...over,
})
const result = (position: number, correct = true): SpellResult => ({ position, recorded: true, correct, expected: '123', diff: [], error_tags: [], explanation: null, duplicate: false })
const summary = { id: 'S1', status: 'SUBMITTED' } as SpellSummary

describe('spellMachine', () => {
  it('starts at the first open item and keeps stored results when resuming', () => {
    const s = startSpellSession(session([item(1, { answered: true, result: result(1) }), item(2), item(3)]), 0)
    expect(s.index).toBe(1)
    expect(s.results[1].correct).toBe(true)
    expect(answeredCount(s)).toBe(1)
  })

  it('opens on the last item when everything is answered, and an EXPIRED session as expired', () => {
    const all = startSpellSession(session([item(1, { result: result(1), answered: true }), item(2, { result: result(2), answered: true })]), 0)
    expect(all.index).toBe(1)
    expect(allAnswered(all)).toBe(true)
    expect(startSpellSession(session([item(1)], { status: 'EXPIRED' }), 0).expired).toBe(true)
  })

  it('builds the answer request with trimmed text, plays and the measured time, and blocks a second submit', () => {
    let s = startSpellSession(session([item(1)]), 1000)
    s = recordPlay(recordPlay(s))
    const { state, request } = submitSpellAnswer(s, '  07700 900123 ', 5200)
    expect(request).toEqual({ position: 1, answer: '07700 900123', plays: 2, response_ms: 4200 })
    expect(canAnswer(state)).toBe(false)
    expect(submitSpellAnswer(state, 'again', 6000).request).toBeNull()
  })

  it('retries the same request after a failure, and not before', () => {
    const s0 = startSpellSession(session([item(1)]), 0)
    const { state, request } = submitSpellAnswer(s0, 'abc', 10)
    expect(retryRequest(state).request).toBeNull()
    const failed = answerFailed(state)
    const again = retryRequest(failed)
    expect(again.request).toEqual(request)
    expect(again.state.pending?.failed).toBe(false)
  })

  it('stores the server result (also a duplicate) and clears the pending request', () => {
    const { state } = submitSpellAnswer(startSpellSession(session([item(1)]), 0), 'abc', 10)
    const done = answerAccepted(state, { ...result(1, false), duplicate: true })
    expect(done.pending).toBeNull()
    expect(done.results[1].duplicate).toBe(true)
    expect(canAnswer(done)).toBe(false)
  })

  it('counts plays up to max_plays only', () => {
    let s = startSpellSession(session([item(1, { max_plays: 2 })]), 0)
    s = recordPlay(recordPlay(recordPlay(s)))
    expect(playsOf(s)).toBe(2)
    expect(canPlay(s)).toBe(false)
    expect(canPlay(startSpellSession(session([item(1)]), 0))).toBe(true)
  })

  it('marks the item as assisted once the transcript was shown', () => {
    const s = startSpellSession(session([item(1)]), 0)
    expect(isAssisted(s)).toBe(false)
    expect(isAssisted(markAssisted(s))).toBe(true)
  })

  it('moves on only after the result, and finishes once when everything is answered', () => {
    let s = startSpellSession(session([item(1), item(2)]), 0)
    expect(nextItem(s, 5)).toBe(s)
    s = answerAccepted(submitSpellAnswer(s, 'a', 1).state, result(1))
    s = nextItem(s, 7)
    expect(currentItem(s)?.position).toBe(2)
    expect(s.shownAt).toBe(7)
    expect(beginFinish(s).call).toBe(false)
    s = answerAccepted(submitSpellAnswer(s, 'b', 9).state, result(2))
    const first = beginFinish(s)
    expect(first.call).toBe(true)
    expect(beginFinish(first.state).call).toBe(false)
    expect(beginFinish(finishFailed(first.state)).call).toBe(true)
    const done = finishSucceeded(first.state, summary)
    expect(done.finish).toBe('done')
    expect(beginFinish(done).call).toBe(false)
  })

  it('an expired session accepts no answer, no play and no finish', () => {
    const s = markExpired(startSpellSession(session([item(1)]), 0))
    expect(canAnswer(s)).toBe(false)
    expect(canPlay(s)).toBe(false)
    expect(beginFinish(s).call).toBe(false)
  })

  it('keeps the unanswered item in place and blocks retries when hearts are exhausted', () => {
    const pending = submitSpellAnswer(startSpellSession(session([item(1), item(2)]), 0), 'answer', 10).state
    const blocked = markHeartsExhausted(pending)
    expect(blocked.pending).toBeNull()
    expect(blocked.heartsExhausted).toBe(true)
    expect(currentItem(blocked)?.position).toBe(1)
    expect(canAnswer(blocked)).toBe(false)
    expect(retryRequest(blocked).request).toBeNull()
  })
})
