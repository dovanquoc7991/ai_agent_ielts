import { describe, expect, it } from 'vitest'
import type { Achievements } from '../../api'
import { prefillFromQuery, spellLink } from './spellLogic'
import { contextSentence, newlyCompleted, selectedTerm } from './vocabLogic'

const q = (key: string, completed: boolean) => ({ key, event: 'x', target: 1, progress: completed ? 1 : 0, completed, completed_at: null, xp: 10 })
const ach = (date: string, ...items: ReturnType<typeof q>[]): Achievements => ({ badges: [], quests: { date, items } })

describe('newlyCompleted', () => {
  it('returns only quests that completed since the snapshot', () => {
    const before = ach('2026-12-08', q('a', true), q('b', false))
    const after = ach('2026-12-08', q('a', true), q('b', true))
    expect(newlyCompleted(before, after).map((x) => x.key)).toEqual(['b'])
  })
  it('ignores a new day', () => {
    expect(newlyCompleted(ach('2026-12-07', q('a', false)), ach('2026-12-08', q('a', true)))).toEqual([])
  })
})

describe('selectedTerm and contextSentence', () => {
  it('accepts a short phrase and collapses spaces', () => {
    expect(selectedTerm('  quiet \n room ')).toBe('quiet room')
  })
  it('refuses empty, long and many-word selections', () => {
    expect(selectedTerm('   ')).toBeNull()
    expect(selectedTerm('one two three four five six')).toBeNull()
    expect(selectedTerm('x'.repeat(121))).toBeNull()
  })
  it('finds the sentence of the selection and caps it', () => {
    expect(contextSentence('First one. The quiet room is free! Last.', 'quiet room')).toBe('The quiet room is free!')
    expect(contextSentence('abc', 'zzz')).toBeNull()
    expect(contextSentence('word ' + 'x'.repeat(400), 'word')?.length).toBe(300)
  })
})

describe('spelling hub link', () => {
  it('round-trips category and level and ignores junk', () => {
    expect(prefillFromQuery(new URLSearchParams(spellLink('NAME', 2).split('?')[1]))).toEqual({ category: 'NAME', level: 2 })
    expect(prefillFromQuery(new URLSearchParams('category=NOPE'))).toBeNull()
    expect(prefillFromQuery(new URLSearchParams('category=PHONE&level=9'))).toEqual({ category: 'PHONE', level: null })
  })
})
