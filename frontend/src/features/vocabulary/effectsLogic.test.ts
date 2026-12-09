import { describe, expect, it } from 'vitest'
import {
  confettiPieces,
  countUpValue,
  didLevelUp,
  MAX_CONFETTI,
  shouldCelebrateGame,
  shouldCelebrateReview,
  swipeRating,
  xpFraction,
} from './effectsLogic'

describe('celebration rules', () => {
  it('celebrates a review only when something was reviewed and the session was strong', () => {
    expect(shouldCelebrateReview({ reviewed: 0, accuracy: null, goalMet: true })).toBe(false)
    expect(shouldCelebrateReview({ reviewed: 10, accuracy: 0.8, goalMet: false })).toBe(true)
    expect(shouldCelebrateReview({ reviewed: 10, accuracy: 0.79, goalMet: false })).toBe(false)
    expect(shouldCelebrateReview({ reviewed: 3, accuracy: 0.3, goalMet: true })).toBe(true)
    expect(shouldCelebrateReview({ reviewed: 3, accuracy: null, goalMet: false })).toBe(false)
  })

  it('celebrates a game at 80% correct or better', () => {
    expect(shouldCelebrateGame({ correct: 10, total: 10 })).toBe(true)
    expect(shouldCelebrateGame({ correct: 8, total: 10 })).toBe(true)
    expect(shouldCelebrateGame({ correct: 7, total: 10 })).toBe(false)
    expect(shouldCelebrateGame({ correct: 0, total: 0 })).toBe(false)
  })

  it('detects a level-up only after a value was seen', () => {
    expect(didLevelUp(null, 3)).toBe(false)
    expect(didLevelUp(2, 2)).toBe(false)
    expect(didLevelUp(2, 3)).toBe(true)
    expect(didLevelUp(3, 2)).toBe(false)
  })
})

describe('confetti', () => {
  it('never creates more than the cap and is repeatable with a seeded source', () => {
    expect(confettiPieces(500)).toHaveLength(MAX_CONFETTI)
    expect(confettiPieces(-3)).toHaveLength(0)
    let seed = 1
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const a = confettiPieces(10, random)
    seed = 1
    expect(confettiPieces(10, random)).toEqual(a)
  })
})

describe('count-up and xp bar', () => {
  it('eases between the values and always ends on the exact target', () => {
    expect(countUpValue(0, 40, 0)).toBe(0)
    expect(countUpValue(0, 40, 0.5)).toBeGreaterThan(20)
    expect(countUpValue(0, 40, 1)).toBe(40)
    expect(countUpValue(0, 40, 7)).toBe(40)
  })

  it('shows the share of the next threshold, full at the top level', () => {
    expect(xpFraction(30, 70)).toBe(0.3)
    expect(xpFraction(0, 0)).toBe(0)
    expect(xpFraction(500, null)).toBe(1)
  })
})

describe('swipe on the flashcard', () => {
  it('rates Good to the right and Again to the left past the threshold', () => {
    expect(swipeRating(120, 10)).toBe('GOOD')
    expect(swipeRating(-120, -10)).toBe('AGAIN')
  })

  it('ignores short or mostly vertical drags (scrolling)', () => {
    expect(swipeRating(40, 0)).toBeNull()
    expect(swipeRating(100, 90)).toBeNull()
    expect(swipeRating(0, 200)).toBeNull()
  })
})
