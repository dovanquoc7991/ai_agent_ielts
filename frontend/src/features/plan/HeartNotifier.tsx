import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { useMyPlan } from './usePlan'
import { consumeAnnounced, useHeartNotice } from './heartNotice'
import { useAuth } from '../auth/authContext'

/** "A heart is back" when the balance grows while the app is open. Not on first load, not over a running exam. */
export function HeartNotifier() {
  const { user } = useAuth()
  return user ? <Watch key={user.id} /> : null
}

function Watch() {
  // Reads the cached plan only: it never starts a request of its own.
  const hearts = useMyPlan(false).data?.hearts
  const { pathname } = useLocation()
  const notice = useHeartNotice()
  const noticeRef = useRef(notice)
  useEffect(() => {
    noticeRef.current = notice
  })
  const previous = useRef<number | null>(null)
  const remaining = typeof hearts?.remaining === 'number' ? hearts.remaining : null
  const limit = typeof hearts?.daily_limit === 'number' ? hearts.daily_limit : null

  useEffect(() => {
    if (remaining === null || limit === null) return
    if (previous.current === null) {
      previous.current = remaining
      return
    }
    // Shown at the next page change after a running test.
    if (/^\/exam\//.test(pathname)) return
    const was = previous.current
    previous.current = remaining
    if (remaining > was && !consumeAnnounced(remaining)) noticeRef.current('back', remaining, limit)
  }, [remaining, limit, pathname])

  return null
}
