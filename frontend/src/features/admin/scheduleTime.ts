/**
 * Admin schedule times: the form uses the admin's browser time zone (datetime-local / date inputs), the API takes and
 * returns ISO 8601 UTC instants. DOM-free.
 */

const pad = (n: number) => String(n).padStart(2, '0')
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** ISO instant -> "YYYY-MM-DDTHH:mm" in the browser time zone; '' for none or an invalid value. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "YYYY-MM-DDTHH:mm" (browser time zone) -> ISO instant; null for '' or an invalid value. */
export function localInputToIso(local: string): string | null {
  if (!local) return null
  const d = new Date(local)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** ISO instant -> "YYYY-MM-DD" in the browser time zone. */
export function isoToLocalDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : localDate(d)
}

/** "YYYY-MM-DD" -> ISO instant of local midnight at the start of that day; with `nextDay`, of the following day. */
export function localDateToIso(date: string, nextDay = false): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const [y, m, d] = date.split('-').map(Number)
  const at = new Date(y, m - 1, d + (nextDay ? 1 : 0), 0, 0, 0, 0)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}

/**
 * An all-day range is stored midnight to midnight local: the last day shown is the day before `ends_at`.
 * Returns the "YYYY-MM-DD" of the last day.
 */
export function allDayEndToLocalDate(endIso: string | null | undefined): string {
  if (!endIso) return ''
  const d = new Date(endIso)
  if (Number.isNaN(d.getTime())) return ''
  return localDate(new Date(d.getTime() - 1))
}

/** The browser's time zone name (e.g. "Asia/Ho_Chi_Minh"), shown next to the date fields. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

/** True when both are set and the end is not after the start (local input strings compare chronologically). */
export const endNotAfterStart = (start: string, end: string): boolean => start !== '' && end !== '' && end <= start
