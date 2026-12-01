/** A band as IELTS writes it ("6.5"), in every language. */
export function bandText(band: number): string {
  return band.toFixed(1)
}

/** The calendar date `days` days away (negative: in the past); setDate keeps DST changes out of it. */
export function daysFromNow(days: number, now = Date.now()): Date {
  const d = new Date(now)
  d.setDate(d.getDate() + days)
  return d
}
