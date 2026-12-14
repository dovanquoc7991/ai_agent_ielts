import { describe, expect, it } from 'vitest'
import { spellLink } from './spellLogic'
import { contextSentence, selectedTerm } from './vocabLogic'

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

describe('spelling recommendation link', () => {
  it('opens the practice page of the category with the level', () => {
    expect(spellLink('NAME', 2)).toBe('/dashboard/practice/spelling/name?level=2')
    expect(spellLink('DATE_TIME', 4)).toBe('/dashboard/practice/spelling/date-time?level=4')
  })
})
