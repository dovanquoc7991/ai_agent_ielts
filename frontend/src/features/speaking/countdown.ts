/**
 * A countdown that reads the clock instead of counting ticks, so a throttled background tab cannot drift: the remaining
 * time is always `end - now`. `onTick` is called when the whole-seconds value changes (and once at the start), `onDone`
 * exactly once at zero. Pause freezes the remaining time. No React, no DOM.
 */
export interface Countdown {
  pause(): void
  resume(): void
  stop(): void
  /** Milliseconds left (never negative). */
  remainingMs(): number
}

export interface CountdownOptions {
  seconds: number
  onTick?: (secondsLeft: number) => void
  onDone?: () => void
  now?: () => number
  tickMs?: number
}

export function startCountdown({ seconds, onTick, onDone, now = Date.now, tickMs = 200 }: CountdownOptions): Countdown {
  let end = now() + seconds * 1000
  let frozen: number | null = null
  let last = -1
  let finished = false
  let timer: ReturnType<typeof setInterval> | null = null

  const remaining = () => (frozen !== null ? frozen : Math.max(0, end - now()))
  const tick = () => {
    const left = Math.ceil(remaining() / 1000)
    if (left !== last) {
      last = left
      onTick?.(left)
    }
    if (left <= 0 && !finished) {
      finished = true
      clear()
      onDone?.()
    }
  }
  const clear = () => {
    if (timer !== null) clearInterval(timer)
    timer = null
  }

  tick()
  if (!finished) timer = setInterval(tick, tickMs)

  return {
    pause() {
      if (frozen !== null || finished) return
      frozen = Math.max(0, end - now())
      clear()
    },
    resume() {
      if (frozen === null || finished) return
      end = now() + frozen
      frozen = null
      timer = setInterval(tick, tickMs)
    },
    stop() {
      finished = true
      clear()
    },
    remainingMs: remaining,
  }
}
