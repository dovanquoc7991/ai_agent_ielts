import { describe, expect, it, vi } from 'vitest'
import type { StudentGroup } from '../../../api'
import { audioAction, audioSummary } from './audio'
import { navCells, partProgress, type FlatQuestion, type NavStatus } from './content'
import { CONTRASTS, DEFAULT_DISPLAY, DISPLAY_KEY, readDisplay, TEXT_SIZES, writeDisplay, type DisplayStore } from './display'
import { emphasiseLimits } from './instruction'
import { clearGap, gapHolding, placeChip } from './matching'
import { gateKey } from './rules'

const memory = (initial: Record<string, string> = {}): DisplayStore & { data: Record<string, string> } => {
  const data = { ...initial }
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v
    },
  }
}

describe('display options (contrast and text size)', () => {
  it('starts at black on white and regular text', () => {
    expect(readDisplay(memory())).toEqual({ contrast: 'default', textSize: 'regular' })
    expect(DEFAULT_DISPLAY).toEqual({ contrast: 'default', textSize: 'regular' })
    expect(CONTRASTS).toEqual(['default', 'whiteOnBlack', 'yellowOnBlack'])
    expect(TEXT_SIZES).toEqual(['regular', 'large', 'xlarge'])
  })

  it('writes and reads back the choice under one key', () => {
    const store = memory()
    expect(writeDisplay({ contrast: 'whiteOnBlack', textSize: 'xlarge' }, store)).toBe(true)
    expect(Object.keys(store.data)).toEqual([DISPLAY_KEY])
    expect(readDisplay(store)).toEqual({ contrast: 'whiteOnBlack', textSize: 'xlarge' })
  })

  it('ignores values that are not allowed, field by field', () => {
    expect(readDisplay(memory({ [DISPLAY_KEY]: JSON.stringify({ contrast: 'neon', textSize: 'large' }) }))).toEqual({ contrast: 'default', textSize: 'large' })
    expect(readDisplay(memory({ [DISPLAY_KEY]: JSON.stringify({ contrast: 'yellowOnBlack', textSize: 99 }) }))).toEqual({ contrast: 'yellowOnBlack', textSize: 'regular' })
    for (const raw of ['not json', 'null', '[]', '"x"', '42', '']) {
      expect(readDisplay(memory({ [DISPLAY_KEY]: raw }))).toEqual(DEFAULT_DISPLAY)
    }
  })

  it('keeps working when storage is missing, blocked or full', () => {
    expect(readDisplay(null)).toEqual(DEFAULT_DISPLAY)
    expect(writeDisplay(DEFAULT_DISPLAY, null)).toBe(false)
    const failing: DisplayStore = {
      getItem: vi.fn(() => {
        throw new Error('blocked')
      }),
      setItem: vi.fn(() => {
        throw new Error('quota')
      }),
    }
    expect(readDisplay(failing)).toEqual(DEFAULT_DISPLAY)
    expect(writeDisplay({ contrast: 'whiteOnBlack', textSize: 'large' }, failing)).toBe(false)
  })
})

describe('matching placement rules', () => {
  it('places a chip and replaces what the gap held', () => {
    expect(placeChip({}, 'Q1', 'A', true)).toEqual([{ id: 'Q1', value: 'A' }])
    expect(placeChip({ Q1: 'A' }, 'Q1', 'B', true)).toEqual([{ id: 'Q1', value: 'B' }])
    expect(placeChip({ Q1: 'A' }, 'Q1', 'A', true)).toEqual([])
  })

  it('moves a chip that may be used once, keeps a reusable one where it is', () => {
    expect(placeChip({ Q1: 'A' }, 'Q2', 'A', false)).toEqual([{ id: 'Q1', value: '' }, { id: 'Q2', value: 'A' }])
    expect(placeChip({ Q1: 'A' }, 'Q2', 'A', true)).toEqual([{ id: 'Q2', value: 'A' }])
  })

  it('returns a chip from its gap and finds the gap that holds a chip', () => {
    expect(clearGap({ Q1: 'A' }, 'Q1')).toEqual([{ id: 'Q1', value: '' }])
    expect(clearGap({ Q1: '' }, 'Q1')).toEqual([])
    expect(gapHolding({ Q1: '', Q2: 'C' }, 'C')).toBe('Q2')
    expect(gapHolding({ Q1: 'A' }, 'B')).toBeNull()
  })
})

describe('instruction word limits', () => {
  it('bolds the capitalised limit and nothing else', () => {
    expect(emphasiseLimits('Write ONE WORD AND/OR A NUMBER for each answer.')).toEqual([
      { text: 'Write ', strong: false },
      { text: 'ONE WORD AND/OR A NUMBER', strong: true },
      { text: ' for each answer.', strong: false },
    ])
    expect(emphasiseLimits('Write NO MORE THAN TWO WORDS.').filter((s) => s.strong).map((s) => s.text)).toEqual(['NO MORE THAN TWO WORDS'])
  })

  it('leaves text without a limit, a single capital word and markup characters as plain text', () => {
    expect(emphasiseLimits('Choose the correct letter.')).toEqual([{ text: 'Choose the correct letter.', strong: false }])
    expect(emphasiseLimits('Use the IELTS format')).toEqual([{ text: 'Use the IELTS format', strong: false }])
    expect(emphasiseLimits('<b>ONE WORD</b>').map((s) => s.text).join('')).toBe('<b>ONE WORD</b>')
    expect(emphasiseLimits('')).toEqual([])
  })
})

describe('audio status of the header', () => {
  it('is null when no part has audio', () => {
    expect(audioSummary({}, 'a')).toBeNull()
  })

  it('lets playing, loading and paused win over the current part, in that order', () => {
    expect(audioSummary({ a: 'ended', b: 'playing' }, 'a')).toBe('playing')
    expect(audioSummary({ a: 'paused', b: 'loading' }, 'a')).toBe('loading')
    expect(audioSummary({ a: 'idle', b: 'paused' }, 'a')).toBe('paused')
  })

  it('otherwise tells whether the current part has finished or not started', () => {
    expect(audioSummary({ a: 'ended', b: 'idle' }, 'a')).toBe('ended')
    expect(audioSummary({ a: 'already_played', b: 'idle' }, 'a')).toBe('ended')
    expect(audioSummary({ a: 'ended', b: 'idle' }, 'b')).toBe('idle')
    expect(audioSummary({ a: 'error' }, undefined)).toBe('idle')
  })
})

describe('what the header audio button does', () => {
  const once = { pauseAllowed: false, replayAllowed: false }
  const free = { pauseAllowed: true, replayAllowed: true }

  it('pauses only when the config allows it, and always resumes a paused recording', () => {
    expect(audioAction('playing', free)).toBe('pause')
    expect(audioAction('playing', once)).toBeNull()
    expect(audioAction('paused', once)).toBe('resume')
    expect(audioAction('paused', free)).toBe('resume')
  })

  it('replays a finished recording only when replay is allowed', () => {
    expect(audioAction('ended', free)).toBe('replay')
    expect(audioAction('ended', once)).toBeNull()
  })

  it('offers play before the start and after a failed start, and nothing while loading or after a refusal', () => {
    for (const state of ['idle', 'error', 'rate'] as const) expect(audioAction(state, once)).toBe('play')
    for (const state of ['loading', 'already_played', 'entitlement'] as const) expect(audioAction(state, free)).toBeNull()
    expect(audioAction(undefined, free)).toBeNull()
  })
})

describe('the audio start sentence', () => {
  it('follows what the recording allows', () => {
    expect(gateKey({ pauseAllowed: false, replayAllowed: false, seekAllowed: false })).toBe('exam.gate.once')
    expect(gateKey({ pauseAllowed: true, replayAllowed: true, seekAllowed: true })).toBe('exam.gate.free')
    expect(gateKey({ pauseAllowed: true, replayAllowed: false, seekAllowed: false })).toBe('exam.gate.pauseOnly')
    expect(gateKey({ pauseAllowed: false, replayAllowed: true, seekAllowed: false })).toBe('exam.gate.replayOnly')
  })
})

describe('footer cells and part progress', () => {
  const group = (id: string, type: string) => ({ id, question_type: type }) as unknown as StudentGroup
  const flat = (id: string, number: number, g: StudentGroup, partIndex = 0): FlatQuestion =>
    ({ id, number, index: number - 1, sectionIndex: 0, partIndex, group: g, question: { id } }) as unknown as FlatQuestion
  const status = (id: string, number: number, over: Partial<NavStatus> = {}): NavStatus => ({
    id,
    number,
    answered: false,
    flagged: false,
    locked: false,
    current: false,
    partIndex: 0,
    ...over,
  })

  const multi = group('G2', 'MULTIPLE_CHOICE_MULTI')
  const single = group('G1', 'MULTIPLE_CHOICE')
  const questions = [flat('Q1', 1, single), flat('Q2', 2, multi), flat('Q3', 3, multi), flat('Q4', 4, single)]

  it('keeps one cell per question, and one cell for a choose-TWO group labelled with its range', () => {
    const cells = navCells(questions, questions.map((q) => status(q.id, q.number)))
    expect(cells.map((c) => [c.id, c.from, c.to, c.size])).toEqual([
      ['Q1', 1, 1, 1],
      ['Q2', 2, 3, 2],
      ['Q4', 4, 4, 1],
    ])
  })

  it('answers a merged cell only when every question is answered; flagged and current when any is', () => {
    const merged = (a2: boolean, a3: boolean, over: Partial<NavStatus> = {}) =>
      navCells(questions, [status('Q1', 1), status('Q2', 2, { answered: a2, ...over }), status('Q3', 3, { answered: a3 }), status('Q4', 4)])[1]
    expect(merged(true, false).answered).toBe(false)
    expect(merged(true, true).answered).toBe(true)
    expect(merged(false, false, { flagged: true }).flagged).toBe(true)
    expect(merged(false, false, { current: true }).current).toBe(true)
    expect(merged(false, false, { locked: true }).locked).toBe(false)
  })

  it('counts per question and lands a part jump on its first unlocked question', () => {
    const statuses = [
      status('Q1', 1, { answered: true, locked: true }),
      status('Q2', 2, { answered: true }),
      status('Q3', 3),
      status('Q4', 4, { partIndex: 1 }),
    ]
    expect(partProgress(statuses, 0)).toEqual({ answered: 2, total: 3, complete: false, firstId: 'Q2' })
    expect(partProgress(statuses, 1)).toEqual({ answered: 0, total: 1, complete: false, firstId: 'Q4' })
    expect(partProgress([status('Q1', 1, { locked: true })], 0).firstId).toBeNull()
  })

  describe('the footer progress line (segments)', () => {
    const part = (answers: boolean[], partIndex = 0) => answers.map((a, i) => status(`P${partIndex}Q${i + 1}`, i + 1, { answered: a, partIndex }))

    it('a part is complete only when every one of its questions is answered; an empty part never is', () => {
      expect(partProgress(part([true, true, true]), 0).complete).toBe(true)
      expect(partProgress(part([true, true, false]), 0).complete).toBe(false)
      expect(partProgress(part([false, false]), 0).complete).toBe(false)
      expect(partProgress([], 0).complete).toBe(false)
    })

    it('one dash per question: green exactly where answered, in order', () => {
      const dashes = (answers: boolean[]) =>
        navCells(
          answers.map((_, i) => flat(`P0Q${i + 1}`, i + 1, single)),
          part(answers),
        ).map((c) => c.answered)
      expect(dashes([true, true, true, true, true, false, false, false, false, false])).toEqual([true, true, true, true, true, false, false, false, false, false])
      expect(dashes([true, true])).toEqual([true, true])
    })

    it('the label segment follows the part, not the single questions, and one part does not affect another', () => {
      const all = [...part([true, true], 0), ...part([true, false], 1)]
      expect(partProgress(all, 0).complete).toBe(true)
      expect(partProgress(all, 1).complete).toBe(false)
      expect(partProgress(all, 1)).toMatchObject({ answered: 1, total: 2 })
    })

    it('a choose-TWO cell is one dash, green only when every pick is made', () => {
      const qs = [flat('A1', 1, single), flat('A2', 2, multi), flat('A3', 3, multi)]
      const dash = (a2: boolean, a3: boolean) => navCells(qs, [status('A1', 1, { answered: true }), status('A2', 2, { answered: a2 }), status('A3', 3, { answered: a3 })]).map((c) => c.answered)
      expect(dash(true, false)).toEqual([true, false])
      expect(dash(true, true)).toEqual([true, true])
    })
  })
})
