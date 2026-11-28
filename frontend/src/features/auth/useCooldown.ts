import { useCallback, useEffect, useState } from 'react'

function readStored(key: string | null): number | null {
  if (!key) return null
  try {
    const raw = sessionStorage.getItem(key)
    const n = raw ? Number(raw) : NaN
    return Number.isFinite(n) && n > Date.now() ? n : null
  } catch {
    return null
  }
}

function writeStored(key: string | null, value: number | null) {
  if (!key) return
  try {
    if (value === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, String(value))
  } catch {
    /* storage blocked: the in-memory cooldown still works */
  }
}

export interface Cooldown {
  secondsLeft: number
  active: boolean
  /** True after a running cooldown reached zero (for the polite "You can ... now" status). */
  ended: boolean
  /** True after start() (for the polite "... in 60 seconds" status). */
  started: boolean
  start: (seconds: number) => void
}

/**
 * Countdown with an optional sessionStorage key so a reload does not reset it. Only the
 * deadline is stored (never any user data). Ticks are display-only; never announce them.
 */
export function useCooldown(storageKey: string | null): Cooldown {
  const [until, setUntil] = useState<number | null>(() => readStored(storageKey))
  const [now, setNow] = useState(() => Date.now())
  const [ended, setEnded] = useState(false)
  const [started, setStarted] = useState(false)

  useEffect(() => {
    if (until === null) return
    const tick = () => {
      const t = Date.now()
      setNow(t)
      if (t >= until) {
        setUntil(null)
        writeStored(storageKey, null)
        setEnded(true)
      }
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [until, storageKey])

  const start = useCallback(
    (seconds: number) => {
      const deadline = Date.now() + seconds * 1000
      writeStored(storageKey, deadline)
      setNow(Date.now())
      setEnded(false)
      setStarted(true)
      setUntil(deadline)
    },
    [storageKey],
  )

  const secondsLeft = until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000))
  return { secondsLeft, active: until !== null && secondsLeft > 0, ended, started, start }
}
