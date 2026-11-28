import { useEffect, useState } from 'react'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** "3 days ago", "in 24 days", "now". Months past 60 days. */
export function relativeText(iso: string, now: number = Date.now(), locale?: string): string {
  const diff = new Date(iso).getTime() - now
  if (Number.isNaN(diff)) return ''
  const abs = Math.abs(diff)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const sign = diff < 0 ? -1 : 1
  if (abs < MINUTE) return rtf.format(0, 'second')
  if (abs < HOUR) return rtf.format(sign * Math.round(abs / MINUTE), 'minute')
  if (abs < DAY) return rtf.format(sign * Math.round(abs / HOUR), 'hour')
  if (abs < 60 * DAY) return rtf.format(sign * Math.round(abs / DAY), 'day')
  return rtf.format(sign * Math.round(abs / (30.4375 * DAY)), 'month')
}

export function formatDate(iso: string, locale?: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(d)
}

export interface RelativeTimeProps {
  iso: string
  showRelative?: boolean
  className?: string
}

/**
 * <time> with the absolute date and, optionally, a muted relative phrase in parentheses.
 * Both live in the DOM so screen readers hear "12 Mar 2027 (in 3 months)". The relative text is
 * refreshed once a minute only while it is "now" or minutes.
 */
export function RelativeTime({ iso, showRelative = false, className }: RelativeTimeProps) {
  const [now, setNow] = useState(() => Date.now())
  const near = Math.abs(new Date(iso).getTime() - now) < HOUR
  useEffect(() => {
    if (!showRelative || !near) return
    const id = window.setInterval(() => setNow(Date.now()), MINUTE)
    return () => window.clearInterval(id)
  }, [showRelative, near])

  const absolute = formatDate(iso)
  if (!absolute) return null
  return (
    <>
      <time dateTime={iso} className={className}>
        {absolute}
      </time>
      {showRelative && <span className="reltime"> ({relativeText(iso, now)})</span>}
    </>
  )
}
