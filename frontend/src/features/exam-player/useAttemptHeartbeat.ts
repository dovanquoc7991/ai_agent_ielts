import { useEffect } from 'react'
import { heartbeatAttempt } from '../../api'

/** How often a running, visible attempt tells the server the learner is active. */
export const HEARTBEAT_MS = 30_000

/**
 * Study time counts active time only: while `active` (the attempt is running in this player) and the tab is visible,
 * send a heartbeat every 30 s. A hidden tab pauses it; it stops when the attempt ends or the player unmounts.
 * Failures are ignored: the next beat tries again, and a closed attempt ends through the player's own flow.
 */
export function useAttemptHeartbeat(attemptId: string, active: boolean) {
  useEffect(() => {
    if (!active) return
    let timer: ReturnType<typeof setInterval> | null = null
    const run = () => {
      if (timer === null) timer = setInterval(() => void heartbeatAttempt(attemptId).catch(() => {}), HEARTBEAT_MS)
    }
    const pause = () => {
      if (timer !== null) clearInterval(timer)
      timer = null
    }
    const onVisibility = () => (document.hidden ? pause() : run())
    if (!document.hidden) run()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      pause()
    }
  }, [attemptId, active])
}
