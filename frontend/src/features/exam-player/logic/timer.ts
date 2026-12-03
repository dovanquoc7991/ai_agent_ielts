/** Server-aligned countdown maths. Pure functions, no DOM and no timers. */

/** Milliseconds to add to the client clock to get server time (re-derived from every server_now). */
export function clockOffset(serverNowIso: string, clientNowMs: number): number {
  const server = Date.parse(serverNowIso)
  return Number.isNaN(server) ? 0 : server - clientNowMs
}

/** Whole seconds left until `deadlineIso` (never negative); null when there is no deadline. */
export function remainingSeconds(deadlineIso: string | null, offsetMs: number, clientNowMs: number): number | null {
  if (deadlineIso === null) return null
  const deadline = Date.parse(deadlineIso)
  if (Number.isNaN(deadline)) return null
  return Math.max(0, Math.ceil((deadline - (clientNowMs + offsetMs)) / 1000))
}

/** Seconds since a start instant, on the server clock (count-up timer). */
export function elapsedSeconds(startIso: string, offsetMs: number, clientNowMs: number): number {
  const start = Date.parse(startIso)
  if (Number.isNaN(start)) return 0
  return Math.max(0, Math.floor((clientNowMs + offsetMs - start) / 1000))
}

/** `mm:ss`, or `h:mm:ss` from one hour. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`
}

export type TimerLevel = 'normal' | 'warning' | 'critical'

/** Styling thresholds of the spec: warning at 5 minutes, critical at 1 minute. */
export function timerLevel(remaining: number): TimerLevel {
  if (remaining <= 60) return 'critical'
  if (remaining <= 300) return 'warning'
  return 'normal'
}

/** Announcement milestones, in seconds. 1800 is announced only when the attempt is longer than that. */
export const MILESTONES = [1800, 600, 300, 60, 0] as const
export type Milestone = (typeof MILESTONES)[number]

/**
 * The smallest milestone crossed when the display moves from `previous` to `next` remaining seconds, else null.
 * Crossing several at once (a tab that slept) announces only the nearest one to the deadline.
 */
export function crossedMilestone(previous: number | null, next: number): Milestone | null {
  if (previous === null || next >= previous) return null
  for (let i = MILESTONES.length - 1; i >= 0; i--) {
    const m = MILESTONES[i]
    if (previous > m && next <= m) return m
  }
  return null
}
