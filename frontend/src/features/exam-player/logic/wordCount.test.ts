import { describe, expect, it } from 'vitest'
import { countWords } from './wordCount'

describe('countWords (whitespace-separated tokens, as the server counts)', () => {
  it('is 0 for empty and blank text', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('  \n\t ')).toBe(0)
  })
  it('counts tokens split on any whitespace, ignoring leading, trailing and repeated gaps', () => {
    expect(countWords('one')).toBe(1)
    expect(countWords('  one   two\nthree\tfour  ')).toBe(4)
  })
  it('counts a hyphenated or punctuated token as one word', () => {
    expect(countWords("well-known, isn't it?")).toBe(3)
  })
  it('splits on non-breaking and other Unicode spaces', () => {
    expect(countWords('a\u00a0b\u2003c')).toBe(3)
  })
})
