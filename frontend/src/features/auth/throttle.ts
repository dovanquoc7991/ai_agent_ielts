import { useCallback, useEffect, useState } from 'react'
import { enT } from '../../i18n/translate'
import type { Translate } from '../../i18n/types'

/** Lock-out deadlines (epoch ms) per action key. Module state on purpose: never persisted. */
const deadlines = new Map<string, number>()

export function resetThrottlesForTests() {
  deadlines.clear()
}

export interface ThrottleState {
  /** Whole seconds left, 0 when not locked. */
  secondsLeft: number
  locked: boolean
  /** True once a lock ran out (drives the polite "You can try again now." status). */
  expired: boolean
  /** Starts a lock. Without a duration the lock still applies, with the generic wait copy. */
  lock: (retryAfterSeconds?: number) => void
  /** Whether the server gave a Retry-After value. */
  known: boolean
  reset: () => void
}

const UNKNOWN_LOCK_SECONDS = 60

function secondsUntil(until: number | undefined): number {
  if (!until) return 0
  return Math.max(0, Math.ceil((until - Date.now()) / 1000))
}

/**
 * 429 handling shared by the auth forms. The deadline survives navigation between auth screens
 * for the same action key. The ticking value is for display only (never announce it).
 */
export function useThrottle(key: string): ThrottleState {
  const [until, setUntil] = useState<number | undefined>(() => deadlines.get(key))
  const [known, setKnown] = useState(true)
  const [secondsLeft, setSecondsLeft] = useState(() => secondsUntil(deadlines.get(key)))
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    if (!until) return
    const tick = () => {
      const left = secondsUntil(until)
      setSecondsLeft(left)
      if (left === 0) {
        deadlines.delete(key)
        setUntil(undefined)
        setExpired(true)
      }
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [until, key])

  const lock = useCallback(
    (retryAfterSeconds?: number) => {
      const seconds = retryAfterSeconds && retryAfterSeconds > 0 ? retryAfterSeconds : UNKNOWN_LOCK_SECONDS
      const deadline = Date.now() + seconds * 1000
      deadlines.set(key, deadline)
      setKnown(Boolean(retryAfterSeconds && retryAfterSeconds > 0))
      setExpired(false)
      setSecondsLeft(seconds)
      setUntil(deadline)
    },
    [key],
  )

  const reset = useCallback(() => {
    deadlines.delete(key)
    setUntil(undefined)
    setSecondsLeft(0)
    setExpired(false)
  }, [key])

  return { secondsLeft, locked: secondsLeft > 0, expired, lock, known, reset }
}

export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/** "42 seconds", "about 2 minutes" (rounded up). English unless a translator is passed. */
export function describeWait(seconds: number, t: Translate = enT): string {
  if (seconds < 60) return t(seconds === 1 ? 'auth.wait.second' : 'auth.wait.seconds', { count: seconds })
  const minutes = Math.ceil(seconds / 60)
  return t(minutes === 1 ? 'auth.wait.minute' : 'auth.wait.minutes', { count: minutes })
}
