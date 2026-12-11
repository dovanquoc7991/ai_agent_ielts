import { describe, expect, it } from 'vitest'
import { feedbackKey, pickPool } from './feedbackMessage'

const base = { retry: 0, streak: 1, maxAttempts: 3 } as const

describe('pickPool', () => {
  it('cheers more the more a word is missed, and skips on the last miss', () => {
    expect(pickPool({ ...base, result: 'wrong', streak: 0 })).toBe('wrong')
    expect(pickPool({ ...base, result: 'wrong', streak: 0, retry: 1 })).toBe('wrongAgain')
    expect(pickPool({ ...base, result: 'wrong', streak: 0, retry: 2 })).toBe('skipped')
  })
  it('celebrates runs of right answers', () => {
    expect(pickPool({ ...base, result: 'correct', streak: 3 })).toBe('streak3')
    expect(pickPool({ ...base, result: 'close', streak: 5 })).toBe('streak5')
    expect(pickPool({ ...base, result: 'correct', streak: 10 })).toBe('streak10')
  })
  it('has its own words for plain, near and recovered answers', () => {
    expect(pickPool({ ...base, result: 'correct' })).toBe('correct')
    expect(pickPool({ ...base, result: 'close' })).toBe('close')
    expect(pickPool({ ...base, result: 'correct', retry: 1 })).toBe('recovered')
  })
})

describe('feedbackKey', () => {
  it('rotates through the wordings of a pool', () => {
    expect(feedbackKey('correct', 0)).toBe('deckPractice.say.correct.0')
    expect(feedbackKey('correct', 4)).toBe('deckPractice.say.correct.1')
  })
})
