import { describe, expect, it } from 'vitest'
import type { ServerCalendarEvent, StudySession } from './scheduleData'
import { clashEnd, conflictedSessionIds, HOUR_HEIGHT, layoutDay, MIN_BLOCK_HEIGHT, sessionSlot, VISIBLE_HOURS } from './scheduleLayout'

const ev = (id: string, startTime: string, endTime: string) => ({ id, startTime, endTime })
const shape = (items: ReturnType<typeof layoutDay<ReturnType<typeof ev>>>) =>
  items.map((x) => (x.type === 'block' ? `${x.event.id}:${x.lane}` : `more:${x.events.map((e) => e.id).join(',')}`))

describe('layoutDay', () => {
  it('keeps a lone block full width at its time', () => {
    expect(layoutDay([ev('a', '09:00', '10:30')])).toEqual([
      { type: 'block', event: ev('a', '09:00', '10:30'), top: HOUR_HEIGHT, height: 1.5 * HOUR_HEIGHT, lane: 'full' },
    ])
  })

  it('puts two overlapping blocks side by side', () => {
    expect(shape(layoutDay([ev('b', '09:30', '10:30'), ev('a', '09:00', '10:00')]))).toEqual(['a:left', 'b:right'])
  })

  it('does not treat touching blocks as overlapping', () => {
    expect(shape(layoutDay([ev('a', '09:00', '10:00'), ev('b', '10:00', '11:00'), ev('c', '11:00', '11:40')]))).toEqual(['a:full', 'b:full', 'c:full'])
  })

  it('reuses a free lane along a chain of overlaps', () => {
    expect(shape(layoutDay([ev('a', '09:00', '10:00'), ev('b', '09:30', '11:00'), ev('c', '10:00', '12:00')]))).toEqual(['a:left', 'b:right', 'c:left'])
  })

  it('collapses three concurrent blocks into the earliest one and a "more" entry over the cluster', () => {
    const items = layoutDay([ev('a', '09:00', '10:00'), ev('b', '09:15', '11:00'), ev('c', '09:30', '10:00')])
    expect(shape(items)).toEqual(['a:left', 'more:a,b,c'])
    expect(items[1]).toMatchObject({ top: HOUR_HEIGHT, height: 2 * HOUR_HEIGHT })
  })

  it('collapses four lanes and shows the preferred block', () => {
    const events = [ev('a', '09:00', '12:00'), ev('b', '09:10', '12:00'), ev('c', '09:20', '12:00'), ev('d', '09:30', '12:00')]
    expect(shape(layoutDay(events, (e) => e.id === 'c'))).toEqual(['c:left', 'more:a,b,c,d'])
  })

  it('counts the minimum height, so short blocks never cover each other', () => {
    // 09:00-09:10 is drawn 38px tall (about 37 minutes).
    const items = layoutDay([ev('a', '09:00', '09:10'), ev('b', '09:20', '09:30')])
    expect(shape(items)).toEqual(['a:left', 'b:right'])
    expect(items[0].height).toBe(MIN_BLOCK_HEIGHT)
  })

  it('keeps blocks outside the visible hours inside the grid', () => {
    const grid = VISIBLE_HOURS * HOUR_HEIGHT
    const [early, across, late] = layoutDay([ev('e', '06:00', '07:00'), ev('x', '19:00', '23:59'), ev('l', '22:00', '23:00')])
    expect(early).toMatchObject({ top: 0, height: MIN_BLOCK_HEIGHT })
    expect(across).toMatchObject({ lane: 'left', height: HOUR_HEIGHT })
    expect(late).toMatchObject({ lane: 'right', top: grid - MIN_BLOCK_HEIGHT, height: MIN_BLOCK_HEIGHT })
  })
})

const session = (id: string, startTime: string, endTime: string, date = '2026-12-09'): StudySession => ({
  id, kind: 'study', title: id, date, startTime, endTime, notes: '',
})
const admin = (id: string, startTime: string, endTime: string, over: Partial<ServerCalendarEvent> = {}): ServerCalendarEvent => ({
  id, kind: 'course', title: id, description: null, date: '2026-12-09', startTime, endTime, allDay: false, link: null,
  startsAt: new Date(2026, 11, 9, 9).toISOString(), endsAt: new Date(2026, 11, 9, 10).toISOString(), ...over,
})

describe('conflicts with administrator items', () => {
  const mine = [session('s', '09:00', '10:00')]

  it.each(['course', 'exam', 'event'] as const)('warns for an overlapping %s', (kind) => {
    expect([...conflictedSessionIds(mine, [admin('x', '09:30', '10:30', { kind })])]).toEqual(['s'])
  })

  it('ignores touching, other days, all-day and multi-day items, and other sessions', () => {
    const items = [
      admin('touch', '10:00', '11:00'),
      admin('other-day', '09:00', '10:00', { date: '2026-12-10', endsAt: null }),
      admin('all-day', '00:00', '23:59', { allDay: true }),
      admin('window', '08:00', '23:59', { endsAt: new Date(2026, 11, 12, 9).toISOString() }),
    ]
    expect(conflictedSessionIds([...mine, session('t', '09:00', '10:00')], items).size).toBe(0)
  })

  it('ends a session\'s clashes at the latest end of each overlap (the earlier of the two ends)', () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 9, h, m).getTime()
    expect(clashEnd(mine[0], [admin('a', '08:30', '09:20'), admin('b', '09:40', '10:30')])).toBe(at(10))
    expect(clashEnd(mine[0], [admin('a', '08:30', '09:20')])).toBe(at(9, 20))
    expect(clashEnd(mine[0], [admin('touch', '10:00', '11:00'), admin('all-day', '00:00', '23:59', { allDay: true })])).toBeNull()
  })

  it('lists the session with everything sharing its time, earliest first', () => {
    const slot = sessionSlot(mine[0], mine, [admin('x', '08:30', '09:30'), admin('later', '12:00', '13:00')])
    expect(slot.map((e) => e.id)).toEqual(['x', 's'])
  })
})
