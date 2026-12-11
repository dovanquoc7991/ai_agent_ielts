import { describe, expect, it } from 'vitest'
import { matchMeaning } from './meaningMatch'

describe('matchMeaning', () => {
  const vi = ['chương trình học, giáo trình']

  it('ignores case, punctuation and extra spaces', () => {
    expect(matchMeaning('  Chương TRÌNH học. ', vi)).toBe('correct')
  })

  it('accepts any one alternative of the meaning', () => {
    expect(matchMeaning('giáo trình', vi)).toBe('correct')
  })

  it('accepts a missing accent or a small typo', () => {
    expect(matchMeaning('chuong trinh hoc', vi)).toBe('correct')
    expect(matchMeaning('chương trình họk', vi)).toBe('correct')
  })

  it('treats a near meaning as close: most of the words are there', () => {
    expect(matchMeaning('make less harmful', ['to make something less harmful'])).toBe('close')
    expect(matchMeaning('chương trình học tập', ['chương trình học'])).toBe('correct')
  })

  it('rejects an unrelated or empty answer', () => {
    expect(matchMeaning('học phí', vi)).toBe('wrong')
    expect(matchMeaning('   ', vi)).toBe('wrong')
    expect(matchMeaning('banana', ['to make something less harmful'])).toBe('wrong')
  })

  it('matches against any of several languages', () => {
    expect(matchMeaning('tuition fees', ['học phí', 'tuition fees'])).toBe('correct')
  })
})
