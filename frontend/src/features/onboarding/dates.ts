/** Local calendar dates as YYYY-MM-DD (what native date inputs and the API use). */
export function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** Today shifted by whole years (clamped to the month's last day, e.g. 29 Feb -> 28 Feb). */
export function yearsFromToday(years: number, today = new Date()): string {
  const year = today.getFullYear() + years
  const lastDay = new Date(year, today.getMonth() + 1, 0).getDate()
  return isoDate(new Date(year, today.getMonth(), Math.min(today.getDate(), lastDay)))
}

/** True for a real calendar date in YYYY-MM-DD form. */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

/**
 * Bounds mirrored from the API (server stays authoritative): date of birth on or before
 * today - 10 years and after today - 101 years (age 10-100); exam date today .. today + 3 years.
 */
export function dateBounds(today = new Date()) {
  return {
    dobMax: yearsFromToday(-10, today),
    /** Exclusive lower bound. */
    dobAfter: yearsFromToday(-101, today),
    examMin: isoDate(today),
    examMax: yearsFromToday(3, today),
  }
}

/** The day after an ISO date (for the inclusive `min` of a date input). */
export function nextDay(value: string): string {
  const [y, m, d] = value.split('-').map(Number)
  return isoDate(new Date(y, m - 1, d + 1))
}
