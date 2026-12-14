import { describe, expect, it } from 'vitest'
import { MAX_ATTEMPTS, nextDue, requeue, tick } from './spellRetry'

describe('spell retry rule', () => {
  it('a wrong item comes back after three other items, then up to three attempts in all', () => {
    let q = requeue([], 1, 0)
    expect(q).toEqual([{ position: 1, retry: 1, wait: 3 }])
    expect(nextDue(q, true)).toBeNull()
    q = tick(tick(tick(q)))
    expect(nextDue(q, true)).toEqual({ position: 1, retry: 1, wait: 0 })
    expect(requeue([], 1, 1)[0].retry).toBe(2)
    expect(requeue([], 1, MAX_ATTEMPTS - 1)).toEqual([])
  })

  it('shows the waiting items one by one once the scored items are used up', () => {
    const q = [...requeue([], 4, 0), ...requeue([], 5, 0)]
    expect(nextDue(q, false)?.position).toBe(4)
    expect(nextDue([], false)).toBeNull()
  })
})
