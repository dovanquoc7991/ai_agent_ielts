import { describe, expect, it } from 'vitest'
import { meaningTokens, nextSetting, pickDistractors, planAnswer, readSetting, seeded, shuffle } from './answerModes'

const others = ['sự khoan dung', 'nhà tuyển dụng', 'giảm nhẹ, làm dịu', 'chương trình học']

describe('answer modes', () => {
  it('cycles type, arrange, choose, random', () => {
    expect(nextSetting('type')).toBe('arrange')
    expect(nextSetting('arrange')).toBe('choose')
    expect(nextSetting('choose')).toBe('random')
    expect(nextSetting('random')).toBe('type')
  })

  it('reads a stored setting and ignores anything else', () => {
    expect(readSetting({ getItem: () => 'choose' })).toBe('choose')
    expect(readSetting({ getItem: () => 'nope' })).toBe('type')
    expect(readSetting(null)).toBe('type')
  })

  it('shuffles deterministically for one seed and keeps every item', () => {
    const a = shuffle([1, 2, 3, 4, 5], seeded(7))
    expect(a).toEqual(shuffle([1, 2, 3, 4, 5], seeded(7)))
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5])
  })

  it('picks distinct wrong choices that differ from the right one', () => {
    const picked = pickDistractors('Chương trình học', [...others, 'sự khoan dung'], seeded(1))
    expect(picked).toHaveLength(3)
    expect(new Set(picked).size).toBe(3)
    expect(picked).not.toContain('chương trình học')
  })

  it('builds a choose plan with the right meaning among 4 options', () => {
    const plan = planAnswer('choose', 'chương trình học', others, 3)
    expect(plan.mode).toBe('choose')
    expect(plan.options).toHaveLength(4)
    expect(plan.options).toContain('chương trình học')
  })

  it('builds an arrange plan whose chips are the words in another order', () => {
    const plan = planAnswer('arrange', 'chương trình học', others, 5)
    expect(plan.mode).toBe('arrange')
    expect([...plan.chips].sort()).toEqual([...meaningTokens('chương trình học')].sort())
    expect(plan.chips.join(' ')).not.toBe('chương trình học')
  })

  it('falls back when a mode is not possible', () => {
    expect(planAnswer('arrange', 'khoan', others, 1).mode).toBe('choose')
    expect(planAnswer('choose', 'khoan', [], 1).mode).toBe('type')
    expect(planAnswer('arrange', 'khoan', [], 1).mode).toBe('type')
  })

  it('random picks a usable mode', () => {
    const modes = new Set(Array.from({ length: 40 }, (_, i) => planAnswer('random', 'chương trình học', others, i).mode))
    expect(modes).toEqual(new Set(['type', 'arrange', 'choose']))
  })
})
