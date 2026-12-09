import type { ScheduleItem, ScheduleKind, StudySessionBody, StudySessionItem } from '../../api'

/** study = the learner's own sessions (stored per account on the server); exam, course and event are the schedule. */
export type CalendarKind = 'study' | ScheduleKind

/** "Up next" shows the nearest three future items within the next 30 days. */
export const UP_NEXT_LIMIT = 3
const LOOKAHEAD_DAYS = 30

/** The next 30 days from `now` (rounded to the minute so the query key stays stable). */
export function lookahead(now: number) {
  const from = new Date(now)
  from.setSeconds(0, 0)
  const to = new Date(from.getTime() + LOOKAHEAD_DAYS * 86_400_000)
  return { from: from.toISOString(), to: to.toISOString() }
}

/** Items that start at or after `now`, nearest first. */
export const futureItems = (items: readonly ScheduleItem[], now: number) =>
  items.filter((item) => new Date(item.starts_at).getTime() >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))

/** A personal study session placed on the calendar, in the browser time zone. */
export interface StudySession {
  id: string
  kind: 'study'
  title: string
  date: string
  startTime: string
  endTime: string
  notes: string
}

/** A server schedule item placed on the calendar, in the browser time zone. */
export interface ServerCalendarEvent {
  id: string
  kind: ScheduleKind
  title: string
  description: string | null
  date: string
  startTime: string
  endTime: string
  allDay: boolean
  link: string | null
  startsAt: string
  endsAt: string | null
}

export type CalendarEvent = StudySession | ServerCalendarEvent

/** The old browser-only store (shared by every account on the browser) and its sample sessions; dropped on load. */
const LEGACY_STORAGE_KEY = 'my-schedule.v1'
const LEGACY_SAMPLE_PREFIX = 'sample-study-'

function dateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addCalendarDays(date: Date, amount: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

export function startOfCalendarWeek(date: Date): Date {
  const start = new Date(date)
  start.setHours(12, 0, 0, 0)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  return start
}

export function calendarDateKey(date: Date): string {
  return dateKey(date)
}

export function parseCalendarDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

const timeOf = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

/**
 * Day and times of a block in the browser time zone. Without an end, or ending on another day, the block runs to 30
 * minutes after the start or to the end of the start day.
 */
function placement(startsAt: string, endsAt: string | null) {
  const start = new Date(startsAt)
  const end = endsAt ? new Date(endsAt) : null
  const sameDay = end !== null && dateKey(end) === dateKey(start)
  const endTime = end && sameDay && end > start ? timeOf(end) : end ? '23:59' : timeOf(new Date(start.getTime() + 30 * 60_000))
  return { date: dateKey(start), startTime: timeOf(start), endTime: endTime > timeOf(start) ? endTime : '23:59' }
}

/** Places a server item on the calendar in the browser time zone. */
export function toCalendarEvent(item: ScheduleItem): ServerCalendarEvent {
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    description: item.description,
    ...placement(item.starts_at, item.ends_at),
    allDay: item.all_day,
    link: item.link,
    startsAt: item.starts_at,
    endsAt: item.ends_at,
  }
}

/** Places a personal study session on the calendar in the browser time zone. */
export function toStudySession(item: StudySessionItem): StudySession {
  return { id: item.id, kind: 'study', title: item.title, ...placement(item.starts_at, item.ends_at), notes: item.notes ?? '' }
}

/** The request body for a session entered as a local date and start/end times ("HH:mm"); instants are sent in UTC. */
export function toStudySessionBody(form: { title: string; date: string; startTime: string; endTime: string; notes: string }): StudySessionBody {
  const at = (time: string) => {
    const [hour, minute] = time.split(':').map(Number)
    const day = parseCalendarDate(form.date)
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute).toISOString()
  }
  const notes = form.notes.trim()
  return { title: form.title.trim(), starts_at: at(form.startTime), ends_at: at(form.endTime), ...(notes ? { notes } : {}) }
}

/** The ISO range of the Monday-Sunday week that starts on `weekStart`, in the browser time zone ([from, to)). */
export function weekRange(weekStart: Date): { from: string; to: string } {
  const from = new Date(weekStart)
  from.setHours(0, 0, 0, 0)
  const to = new Date(from)
  to.setDate(to.getDate() + 7)
  return { from: from.toISOString(), to: to.toISOString() }
}

/**
 * Removes the old browser-only study sessions (and any sample sessions an earlier version stored) once. Storage that
 * cannot be read is left alone: there is nothing of ours to clean up there.
 */
export function clearLegacyStudySessions(): void {
  try {
    const stale: string[] = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (key === LEGACY_STORAGE_KEY || key?.startsWith(LEGACY_SAMPLE_PREFIX)) stale.push(key)
    }
    stale.forEach((key) => localStorage.removeItem(key))
  } catch (error) {
    if (!(error instanceof DOMException)) throw error
  }
}

/** The item a refused save overlaps (`conflict` of a `schedule_conflict` 422), or null when the details are unusable. */
export function toScheduleConflict(data: unknown): { title: string; starts_at: string; ends_at: string } | null {
  const conflict = (data as { conflict?: Record<string, unknown> } | undefined)?.conflict
  const { title, starts_at, ends_at } = conflict ?? {}
  if (typeof title !== 'string' || typeof starts_at !== 'string' || typeof ends_at !== 'string') return null
  if (Number.isNaN(Date.parse(starts_at)) || Number.isNaN(Date.parse(ends_at))) return null
  return { title, starts_at, ends_at }
}
