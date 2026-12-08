import { calendarDateKey, parseCalendarDate, type CalendarEvent, type ServerCalendarEvent, type StudySession } from './scheduleData'

/** Pure geometry and overlap rules of the week calendar (no DOM). */

export const START_HOUR = 8
export const VISIBLE_HOURS = 12
export const HOUR_HEIGHT = 62
export const MIN_BLOCK_HEIGHT = 38

interface Timed {
  /** "HH:mm", same day. */
  startTime: string
  endTime: string
}

export type DayLayoutItem<T> =
  | { type: 'block'; event: T; top: number; height: number; lane: 'full' | 'left' | 'right' }
  | { type: 'more'; events: T[]; top: number; height: number }

const GRID_HEIGHT = VISIBLE_HOURS * HOUR_HEIGHT

function offsetOf(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return (((hour - START_HOUR) * 60 + minute) * HOUR_HEIGHT) / 60
}

/** The drawn extent of a block: at least the minimum height, and kept inside the visible hours. */
function extentOf(event: Timed) {
  const top = Math.min(Math.max(offsetOf(event.startTime), 0), GRID_HEIGHT - MIN_BLOCK_HEIGHT)
  const bottom = Math.max(Math.min(offsetOf(event.endTime), GRID_HEIGHT), top + MIN_BLOCK_HEIGHT)
  return { top, bottom }
}

/**
 * Places the timed events of one day. Blocks whose drawn extents overlap (transitively) form a cluster: one lane is
 * full width, two lanes sit side by side, and three or more show one block (the earliest preferred one, else the
 * earliest) beside a "more" entry spanning the cluster.
 */
export function layoutDay<T extends Timed>(events: readonly T[], isPreferred: (event: T) => boolean = () => false): DayLayoutItem<T>[] {
  const placed = events
    .map((event) => ({ event, ...extentOf(event) }))
    .sort((a, b) => a.top - b.top || a.event.startTime.localeCompare(b.event.startTime))

  const clusters: (typeof placed)[] = []
  let clusterBottom = -Infinity
  for (const entry of placed) {
    if (entry.top >= clusterBottom) clusters.push([])
    clusters[clusters.length - 1].push(entry)
    clusterBottom = Math.max(clusterBottom, entry.bottom)
  }

  return clusters.flatMap((cluster): DayLayoutItem<T>[] => {
    // Greedy columns: each block takes the first lane that is free at its top.
    const laneBottoms: number[] = []
    const lanes = cluster.map(({ top, bottom }) => {
      const free = laneBottoms.findIndex((end) => end <= top)
      const lane = free === -1 ? laneBottoms.length : free
      laneBottoms[lane] = bottom
      return lane
    })
    const block = ({ event, top, bottom }: (typeof placed)[number], lane: 'full' | 'left' | 'right'): DayLayoutItem<T> => ({
      type: 'block',
      event,
      top,
      height: bottom - top,
      lane,
    })

    if (laneBottoms.length === 1) return cluster.map((entry) => block(entry, 'full'))
    if (laneBottoms.length === 2) return cluster.map((entry, i) => block(entry, lanes[i] === 0 ? 'left' : 'right'))

    const lead = cluster.find((entry) => isPreferred(entry.event)) ?? cluster[0]
    const top = cluster[0].top
    return [
      block(lead, 'left'),
      { type: 'more', events: cluster.map((entry) => entry.event), top, height: Math.max(...laneBottoms) - top },
    ]
  })
}

/** Touching ranges (one ends when the other starts) do not overlap. */
const overlaps = (a: Timed, b: Timed) => a.startTime < b.endTime && b.startTime < a.endTime

/** An administrator item that can clash with a session: timed, and not running into a later day. */
const canClash = (item: ServerCalendarEvent) =>
  !item.allDay && (item.endsAt === null || calendarDateKey(new Date(item.endsAt)) === item.date)

/** Ids of the learner's sessions that overlap a course session, test or event. */
export function conflictedSessionIds(sessions: readonly StudySession[], items: readonly ServerCalendarEvent[]): Set<string> {
  const timed = items.filter(canClash)
  return new Set(
    sessions.filter((session) => timed.some((item) => item.date === session.date && overlaps(session, item))).map((s) => s.id),
  )
}

/**
 * When the last clash of a session ends (epoch ms): each clash runs until the earlier of the two ends, and the latest of
 * those counts. Null when the session clashes with nothing.
 */
export function clashEnd(session: StudySession, items: readonly ServerCalendarEvent[]): number | null {
  const ends = items
    .filter((item) => canClash(item) && item.date === session.date && overlaps(session, item))
    .map((item) => (item.endTime < session.endTime ? item.endTime : session.endTime))
    .sort()
  if (ends.length === 0) return null
  const [hour, minute] = ends[ends.length - 1].split(':').map(Number)
  const day = parseCalendarDate(session.date)
  day.setHours(hour, minute, 0, 0)
  return day.getTime()
}

/** A session together with everything that shares its time, earliest first. */
export function sessionSlot(session: StudySession, sessions: readonly StudySession[], items: readonly ServerCalendarEvent[]): CalendarEvent[] {
  const others: CalendarEvent[] = [...sessions.filter((other) => other.id !== session.id), ...items.filter(canClash)]
  return [session, ...others.filter((other) => other.date === session.date && overlaps(session, other))].sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  )
}
