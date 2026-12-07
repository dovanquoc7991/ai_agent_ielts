import { describe, expect, it } from 'vitest'
import { allDayEndToLocalDate, browserTimeZone, endNotAfterStart, isoToLocalDate, isoToLocalInput, localDateToIso, localInputToIso } from './scheduleTime'

describe('admin schedule time helpers', () => {
  it('round-trips a local date-time through an ISO instant', () => {
    const iso = localInputToIso('2026-12-20T09:30')!
    expect(iso).toMatch(/Z$/)
    expect(new Date(iso).getHours()).toBe(9)
    expect(isoToLocalInput(iso)).toBe('2026-12-20T09:30')
    expect(localInputToIso('')).toBeNull()
    expect(localInputToIso('not a date')).toBeNull()
    expect(isoToLocalInput(null)).toBe('')
    expect(isoToLocalInput('bad')).toBe('')
  })

  it('stores all-day ranges midnight to midnight local, and shows the last day back', () => {
    const start = localDateToIso('2026-12-24')!
    const end = localDateToIso('2026-12-25', true)!
    expect(new Date(start).getHours()).toBe(0)
    expect(new Date(end).getTime() - new Date(start).getTime()).toBeGreaterThanOrEqual(47 * 3_600_000)
    expect(isoToLocalDate(start)).toBe('2026-12-24')
    expect(allDayEndToLocalDate(end)).toBe('2026-12-25')
    expect(localDateToIso('2026-13')).toBeNull()
  })

  it('names the time zone and checks the order of start and end', () => {
    expect(browserTimeZone()).not.toBe('')
    expect(endNotAfterStart('2026-12-20T10:00', '2026-12-20T09:00')).toBe(true)
    expect(endNotAfterStart('2026-12-20T10:00', '2026-12-20T10:00')).toBe(true)
    expect(endNotAfterStart('2026-12-20T10:00', '2026-12-20T11:00')).toBe(false)
    expect(endNotAfterStart('', '2026-12-20T11:00')).toBe(false)
  })
})
