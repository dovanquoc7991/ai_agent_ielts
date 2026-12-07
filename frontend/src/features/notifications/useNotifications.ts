import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getNotifications, markNotificationsRead, queryKeys } from '../../api'
import { useAuth } from '../auth/authContext'

/** How often the feed is read again; it keeps running in background tabs (at the browser's throttled rate). */
export const NOTIFICATIONS_POLL_MS = 60_000

/** The signed-in user's notification feed (bell and popups); idle for guests. */
export function useNotifications() {
  const { user } = useAuth()
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: ({ signal }) => getNotifications(signal),
    enabled: user !== null,
    refetchInterval: NOTIFICATIONS_POLL_MS,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  })
}

/** Marks some notifications (or all) as read, then reads the feed again. */
export function useMarkNotificationsRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { keys: string[] } | { all: true }) => markNotificationsRead(body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
  })
}
