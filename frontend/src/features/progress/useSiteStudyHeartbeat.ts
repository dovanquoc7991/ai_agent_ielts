import { useEffect } from 'react'
import { heartbeatStudyTime } from '../../api/progress'

export const SITE_STUDY_HEARTBEAT_MS = 30_000

export function useSiteStudyHeartbeat(active: boolean) {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null
    let running = false
    let pending = Promise.resolve()
    const send = (isActive: boolean) => {
      pending = pending.then(() => heartbeatStudyTime(isActive)).catch((error: unknown) => {
        console.error('Unable to record website study time', error)
      })
    }
    const pause = () => {
      if (timer !== null) clearInterval(timer)
      timer = null
      if (running) {
        running = false
        send(false)
      }
    }
    const start = () => {
      if (running) return
      running = true
      send(true)
      timer = setInterval(() => send(true), SITE_STUDY_HEARTBEAT_MS)
    }
    const onVisibility = () => (document.hidden ? pause() : start())

    if (active && !document.hidden) start()
    else send(false)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      pause()
    }
  }, [active])
}
