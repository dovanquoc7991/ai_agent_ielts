import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getNotifications, markNotificationsRead, queryKeys } from '../../api'
import { useAuth } from '../auth/authContext'

/** How often the feed is read again; it keeps running in background tabs (at the browser's throttled rate). */
export const NOTIFICATIONS_POLL_MS = 60_000
/** Margin after a trigger instant, so the server already counts it as fired. */
const TRIGGER_MARGIN_MS = 1_000
const MIN_TIMER_MS = 1_000
const MAX_TIMER_MS = 86_400_000

/**
 * The signed-in user's notification feed (bell and popups); idle for guests. Besides the poll, it is read again at
 * the server's next trigger instant, when the tab becomes visible and on reconnect.
 */
export function useNotifications() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const enabled = user !== null
  const feed = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: ({ signal }) => getNotifications(signal),
    enabled,
    refetchInterval: NOTIFICATIONS_POLL_MS,
    refetchIntervalInBackground: true,
    // React Query's "focus" is the document's visibilitychange.
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    staleTime: 0,
  })

  const nextTriggerAt = feed.data?.next_trigger_at
  const serverNow = feed.data?.server_now
  const { dataUpdatedAt } = feed
  useEffect(() => {
    if (!enabled || !nextTriggerAt || !serverNow) return
    // Measured on the server clock, so a wrong browser clock does not matter.
    const ahead = Date.parse(nextTriggerAt) - Date.parse(serverNow)
    // Not in the future (or unreadable): leave it to the poll rather than refetch in a loop.
    if (!(ahead > 0)) return
    const delay = ahead - (Date.now() - dataUpdatedAt) + TRIGGER_MARGIN_MS
    // Every user of this hook sets a timer, yet one request is made: a later timer joins the request in flight
    // (no cancelRefetch), or does nothing when the feed has already been read again.
    const refetch = () => {
      if (queryClient.getQueryState(queryKeys.notifications)?.dataUpdatedAt !== dataUpdatedAt) return
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications }, { cancelRefetch: false })
    }
    const timer = window.setTimeout(refetch, Math.min(MAX_TIMER_MS, Math.max(MIN_TIMER_MS, delay)))
    return () => window.clearTimeout(timer)
  }, [enabled, nextTriggerAt, serverNow, dataUpdatedAt, queryClient])

  return feed
}

/** Marks some notifications (or all) as read, then reads the feed again. */
export function useMarkNotificationsRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { keys: string[] } | { all: true }) => markNotificationsRead(body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
  })
}
