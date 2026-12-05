import { describe, expect, it } from 'vitest'
import { clampRatio, defaultRatio, ratioAfterKey, ratioBounds, SPLIT_MIN_WIDTH } from './split'

describe('split pane maths', () => {
  it('keeps both panes at least 360px wide', () => {
    expect(SPLIT_MIN_WIDTH).toBe(732)
    expect(ratioBounds(1200)).toEqual({ min: 30, max: 70 })
    expect(clampRatio(5, 1200)).toBe(30)
    expect(clampRatio(95, 1200)).toBe(70)
    expect(clampRatio(44.6, 1200)).toBe(45)
  })

  it('has no room to move at the narrowest split width', () => {
    expect(ratioBounds(732)).toEqual({ min: 50, max: 50 })
    expect(ratioBounds(500)).toEqual({ min: 50, max: 50 })
  })

  it('defaults to half on a desktop and a little less on a tablet', () => {
    expect(defaultRatio(true)).toBe(50)
    expect(defaultRatio(false)).toBe(45)
  })

  it('moves by keys inside the bounds and ignores other keys', () => {
    expect(ratioAfterKey('ArrowLeft', 50, 1200)).toBe(45)
    expect(ratioAfterKey('ArrowRight', 68, 1200)).toBe(70)
    expect(ratioAfterKey('Home', 50, 1200)).toBe(30)
    expect(ratioAfterKey('End', 50, 1200)).toBe(70)
    expect(ratioAfterKey('a', 50, 1200)).toBeNull()
  })
})
