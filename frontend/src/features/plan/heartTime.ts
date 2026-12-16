const pad = (n: number) => String(n).padStart(2, '0')

/** "42:18" under one hour, "1h 05m" from one hour. Never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  if (total >= 3600) return `${Math.floor(total / 3600)}h ${pad(Math.floor((total % 3600) / 60))}m`
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

/** "6h 12m" or "42m": the time left until the midnight refill. */
export function formatLeft(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60000))
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m` : `${minutes}m`
}

/** The refill time of day (24 h) in the plan's timezone. */
export function formatClock(iso: string, timeZone: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(new Date(iso))
  } catch {
    return ''
  }
}
