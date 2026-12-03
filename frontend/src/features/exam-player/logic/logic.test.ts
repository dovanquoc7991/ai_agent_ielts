import { describe, expect, it } from 'vitest'
import type { StudentContent } from '../../../api'
import { resolveFlags } from './config'
import { answersFromServer, buildContent, countAnswers, navStatuses } from './content'
import { connectionOf, FAILED_AFTER, initialPlayerState, playerReducer, saveIndicatorOf, type PlayerEvent, type PlayerState } from './playerMachine'
import { ruleKeys } from './rules'
import { clockOffset, crossedMilestone, elapsedSeconds, formatClock, remainingSeconds, timerLevel } from './timer'

describe('timer maths', () => {
  it('counts down against the server clock, not the client clock', () => {
    // The client clock is 5 minutes behind the server.
    const clientNow = Date.parse('2026-12-03T09:55:00Z')
    const offset = clockOffset('2026-12-03T10:00:00Z', clientNow)
    expect(offset).toBe(5 * 60_000)
    expect(remainingSeconds('2026-12-03T10:30:00Z', offset, clientNow)).toBe(1800)
    // 10 seconds later on the client clock.
    expect(remainingSeconds('2026-12-03T10:30:00Z', offset, clientNow + 10_000)).toBe(1790)
  })

  it('never goes below zero and returns null without a deadline', () => {
    expect(remainingSeconds('2026-12-03T10:00:00Z', 0, Date.parse('2026-12-03T11:00:00Z'))).toBe(0)
    expect(remainingSeconds(null, 0, 0)).toBeNull()
    expect(remainingSeconds('not a date', 0, 0)).toBeNull()
    expect(clockOffset('garbage', 5)).toBe(0)
  })

  it('formats mm:ss and h:mm:ss', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(65)).toBe('01:05')
    expect(formatClock(3600)).toBe('1:00:00')
    expect(formatClock(5025)).toBe('1:23:45')
    expect(elapsedSeconds('2026-12-03T10:00:00Z', 0, Date.parse('2026-12-03T10:01:30Z'))).toBe(90)
  })

  it('applies the warning thresholds', () => {
    expect(timerLevel(600)).toBe('normal')
    expect(timerLevel(300)).toBe('warning')
    expect(timerLevel(61)).toBe('warning')
    expect(timerLevel(60)).toBe('critical')
    expect(timerLevel(0)).toBe('critical')
  })

  it('reports only the milestone crossed, nearest to the deadline when several are skipped', () => {
    expect(crossedMilestone(null, 100)).toBeNull()
    expect(crossedMilestone(601, 600)).toBe(600)
    expect(crossedMilestone(600, 599)).toBeNull()
    expect(crossedMilestone(302, 299)).toBe(300)
    expect(crossedMilestone(61, 60)).toBe(60)
    expect(crossedMilestone(1, 0)).toBe(0)
    expect(crossedMilestone(700, 200)).toBe(300)
    expect(crossedMilestone(100, 100)).toBeNull()
  })
})

describe('resolveFlags', () => {
  it('derives behaviour from the config, not from a mode name', () => {
    const partTest = resolveFlags(
      { audio: { replay: false, pausable: false }, navigation: { order: 'free', return_to_previous_section: true }, review: { flagging: true }, feedback: { mode: 'after_submit', explanations: true }, autosave: { interval_ms: 2000 } },
      true,
    )
    expect(partTest.audio).toEqual({ replayAllowed: false, pauseAllowed: false, seekAllowed: false })
    expect(partTest.navigation).toEqual({ allowPrevious: true, returnToPreviousSection: true })
    expect(partTest.review.allowFlag).toBe(true)
    expect(partTest.timer.countdown).toBe(true)
    expect(partTest.autosave.intervalMs).toBe(2000)
    const practice = resolveFlags({ audio: { replay: true, pausable: true } }, false)
    expect(practice.audio).toEqual({ replayAllowed: true, pauseAllowed: true, seekAllowed: true })
    expect(practice.timer.countdown).toBe(false)
  })

  it('falls back to the strictest values for missing or invalid config', () => {
    const f = resolveFlags(undefined, false)
    expect(f.audio).toEqual({ replayAllowed: false, pauseAllowed: false, seekAllowed: false })
    expect(f.review.allowFlag).toBe(false)
    expect(f.feedback).toEqual({ mode: 'none', explanations: false })
    expect(f.autosave.intervalMs).toBe(3000)
    expect(resolveFlags({ autosave: { interval_ms: 5 } }, false).autosave.intervalMs).toBe(3000)
    expect(f.autosave.graceSeconds).toBe(10)
    expect(resolveFlags({ autosave: { grace_seconds: 25 } }, true).autosave.graceSeconds).toBe(25)
    expect(resolveFlags({ autosave: { grace_seconds: -1 } }, true).autosave.graceSeconds).toBe(10)
    expect(resolveFlags({ navigation: { order: 'forward_only', return_to_previous_section: true } }, false).navigation).toEqual({
      allowPrevious: false,
      returnToPreviousSection: false,
    })
  })

  it('lists the rules from the flags', () => {
    const once = ruleKeys(resolveFlags({ audio: { replay: false, pausable: false } }, true), true)
    expect(once).toContain('exam.rules.audioOnce')
    expect(once).toContain('exam.rules.audioNoPause')
    expect(once).toContain('exam.rules.timed')
    const free = ruleKeys(resolveFlags({ audio: { replay: true, pausable: true }, review: { flagging: true } }, false), false)
    expect(free).toContain('exam.rules.audioReplay')
    expect(free).toContain('exam.rules.flagging')
    expect(free).toContain('exam.rules.untimed')
  })
})

const q = (id: string, position: number, number: number | null) => ({ id, position, marks: 1, slot_label: null, payload: [], number })
const content: StudentContent = {
  sections: [
    {
      title: 'Listening',
      skill: 'LISTENING',
      position: 1,
      parts: [
        {
          label: 'Part 1',
          position: 1,
          instruction: null,
          passage: null,
          items: [{ position: 1, number_start: 1, number_end: 2, group: { id: 'G1', skill: 'LISTENING', question_type: 'SHORT_ANSWER', title: 'g', instruction: null, scoring_mode: 'ORDERED', payload: [], passage_id: null, questions: [q('Q1', 1, 1), q('Q2', 2, 2)] } }],
        },
        {
          label: 'Part 2',
          position: 2,
          instruction: null,
          passage: null,
          items: [{ position: 1, number_start: 3, number_end: 3, group: { id: 'G2', skill: 'LISTENING', question_type: 'SHORT_ANSWER', title: 'g', instruction: null, scoring_mode: 'ORDERED', payload: [], passage_id: null, questions: [q('Q3', 1, 3)] } }],
        },
      ],
    },
  ],
}

describe('content model and navigator states', () => {
  const model = buildContent(content)
  const flags = resolveFlags({ review: { flagging: true } }, true)

  it('orders questions across parts with their ranges', () => {
    expect(model.questions.map((x) => [x.id, x.number, x.partIndex])).toEqual([['Q1', 1, 0], ['Q2', 2, 0], ['Q3', 3, 1]])
    expect(model.parts.map((p) => [p.first, p.last, p.position])).toEqual([[1, 2, 1], [3, 3, 2]])
  })

  it('marks answered, flagged and current without exposing answer content', () => {
    const answers = answersFromServer([
      { question_id: 'Q1', value: 'cat', flagged: false },
      { question_id: 'Q2', value: '  ', flagged: true },
    ])
    const s = navStatuses(model.questions, answers, 'Q2', flags)
    expect(s.map((x) => ({ n: x.number, a: x.answered, f: x.flagged, c: x.current, l: x.locked }))).toEqual([
      { n: 1, a: true, f: false, c: false, l: false },
      { n: 2, a: false, f: true, c: true, l: false },
      { n: 3, a: false, f: false, c: false, l: false },
    ])
    expect(Object.keys(s[0]).sort()).toEqual(['answered', 'current', 'flagged', 'id', 'locked', 'number', 'partIndex'])
    expect(countAnswers(model.questions, answers)).toEqual({ total: 3, answered: 1, unanswered: 2, flagged: 1 })
  })

  it('locks earlier questions in a forward-only configuration but not in a free one', () => {
    const forward = resolveFlags({ navigation: { order: 'forward_only' } }, true)
    const locked = navStatuses(model.questions, {}, 'Q2', forward).map((x) => x.locked)
    expect(locked).toEqual([true, false, false])
    expect(navStatuses(model.questions, {}, 'Q2', flags).some((x) => x.locked)).toBe(false)
  })
})

describe('player state machine', () => {
  const run = (events: PlayerEvent[], from: PlayerState = initialPlayerState()) => events.reduce(playerReducer, from)
  const autosave = (over: Partial<import('./autosave').AutosaveState>) => ({
    type: 'SAVE' as const,
    autosave: { status: 'idle' as const, pending: 0, failures: 0, lastError: null, blocked: null, rejected: 0, ...over },
  })

  it('goes initializing -> in progress -> reviewing -> submitting -> submitted', () => {
    expect(initialPlayerState().phase).toBe('initializing')
    const s1 = run([{ type: 'LOADED', restored: true }])
    expect(s1).toMatchObject({ phase: 'in_progress', restored: true })
    expect(run([{ type: 'OPEN_REVIEW' }], s1).phase).toBe('reviewing')
    const submitting = run([{ type: 'OPEN_REVIEW' }, { type: 'SUBMIT_START' }], s1)
    expect(submitting.phase).toBe('submitting')
    expect(run([{ type: 'SUBMIT_DONE' }], submitting).phase).toBe('submitted')
  })

  it('returns to the summary with the failure when a submit fails, keeping the answers', () => {
    const s = run([{ type: 'LOADED', restored: false }, { type: 'OPEN_REVIEW' }, { type: 'SUBMIT_START' }, { type: 'SUBMIT_FAILED', failure: 'network' }])
    expect(s).toMatchObject({ phase: 'reviewing', submitFailure: 'network' })
    expect(run([{ type: 'SUBMIT_START' }], s).submitFailure).toBeNull()
  })

  it('ignores actions that do not fit the phase', () => {
    expect(run([{ type: 'OPEN_REVIEW' }]).phase).toBe('initializing')
    expect(run([{ type: 'SUBMIT_START' }]).phase).toBe('initializing')
    expect(run([{ type: 'LOADED', restored: false }, { type: 'SUBMIT_DONE' }, { type: 'EXPIRED' }]).phase).toBe('submitted')
  })

  it('derives the connection and save indicator from the autosave state', () => {
    const base = run([{ type: 'LOADED', restored: false }])
    expect(connectionOf(base)).toBe('online')
    expect(saveIndicatorOf(base)).toBe('saved')
    const dirty = run([autosave({ pending: 1 })], base)
    expect(saveIndicatorOf(dirty)).toBe('saving')
    const offline = run([autosave({ status: 'retrying', failures: 1, lastError: 'network', pending: 1 })], base)
    expect(connectionOf(offline)).toBe('offline')
    expect(saveIndicatorOf(offline)).toBe('retrying')
    const reconnecting = run([autosave({ status: 'saving', failures: 1, lastError: 'network', pending: 1 })], base)
    expect(connectionOf(reconnecting)).toBe('reconnecting')
    const failed = run([autosave({ status: 'retrying', failures: FAILED_AFTER, lastError: 'server', pending: 1 })], base)
    expect(saveIndicatorOf(failed)).toBe('failed')
    expect(connectionOf(failed)).toBe('online')
    expect(connectionOf(run([{ type: 'BROWSER_OFFLINE' }], base))).toBe('offline')
  })

  it('announces a restored connection once the queue recovers', () => {
    const base = run([{ type: 'LOADED', restored: false }, autosave({ status: 'retrying', failures: 2, lastError: 'network', pending: 1 })])
    const recovered = run([autosave({})], base)
    expect(recovered.reconnected).toBe(true)
    expect(run([{ type: 'DISMISS_NOTICES' }], recovered).reconnected).toBe(false)
  })

  it('maps a blocked queue to taken over, expired or already ended', () => {
    const base = run([{ type: 'LOADED', restored: false }])
    expect(run([autosave({ status: 'blocked', blocked: 'taken_over', pending: 1 })], base).takenOver).toBe(true)
    expect(run([autosave({ status: 'blocked', blocked: 'expired', pending: 1 })], base).phase).toBe('expired')
    expect(run([autosave({ status: 'blocked', blocked: 'closed', pending: 1 })], base).phase).toBe('closed')
    const taken = run([{ type: 'TAKEN_OVER' }], base)
    expect(run([{ type: 'CONTINUE_HERE' }], taken).takenOver).toBe(false)
  })

  it('a queue stopped for good (rejected writes) is a failed save, and it recovers when the queue does', () => {
    const base = run([{ type: 'LOADED', restored: false }])
    const refused = run([autosave({ status: 'blocked', blocked: 'rejected', pending: 2 })], base)
    expect(refused.writesRefused).toBe(true)
    expect(refused.phase).toBe('in_progress')
    expect(saveIndicatorOf(refused)).toBe('failed')
    expect(run([autosave({})], refused).writesRefused).toBe(false)
  })

  it('ABANDONED and "closed" are not active phases: a late expiry or takeover is ignored', () => {
    const abandoned = run([{ type: 'LOADED', restored: false }, { type: 'LOAD_ENDED', outcome: 'abandoned' }])
    expect(abandoned.phase).toBe('abandoned')
    expect(run([{ type: 'EXPIRED' }, { type: 'TAKEN_OVER' }], abandoned)).toMatchObject({ phase: 'abandoned', takenOver: false })
  })

  it('expiry from the server wins over an in-flight submit', () => {
    const s = run([{ type: 'LOADED', restored: false }, { type: 'SUBMIT_START' }, { type: 'EXPIRED' }])
    expect(s.phase).toBe('expired')
  })
})
