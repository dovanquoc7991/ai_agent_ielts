import type { StudyDay } from '../../api'

/** One day of the Monday-to-Sunday activity chart; `future` days have not happened yet (in the summary's timezone). */
export interface WeekDay extends StudyDay {
  future: boolean
}

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Today's calendar date (YYYY-MM-DD) in a timezone. */
export function todayIn(timezone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/**
 * The seven days of the week that starts on `monday`, filled from `byDay` (missing days count as zero) and flagged
 * `future` after `today`, so the chart keeps a column for every day. DOM-free.
 */
export function weekDays(byDay: StudyDay[], monday: string, today: string): WeekDay[] {
  const known = new Map(byDay.map((d) => [d.date, d]))
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i)
    const day = known.get(date)
    return { date, seconds: day?.seconds ?? 0, attempts: day?.attempts ?? 0, future: date > today }
  })
}

/** Monday of the week that contains `date` (YYYY-MM-DD). */
export function mondayOf(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
  return addDays(date, -((weekday + 6) % 7))
}
