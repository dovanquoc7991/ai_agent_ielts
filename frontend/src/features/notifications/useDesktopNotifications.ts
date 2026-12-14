import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from '../auth/authContext'
import { desktopPermission, readDesktopPref } from './desktop'
import { desktopCandidates, notificationCopy, readNotified, rememberNotified, targetOf } from './notificationText'
import { readMutedReminders } from './reminderPrefs'
import { useNotifications } from './useNotifications'

/** At most this many alerts per feed update; any others are raised on the next poll. */
const MAX_PER_UPDATE = 3
const ICON = '/brand/ttr-favicon-512.png'

/**
 * Raises an operating-system notification for each new unread notification while permission is granted and the
 * user's switch is on, whether or not the tab is visible (the bell list is the only in-page surface). Each key is
 * raised once per user; only notifications fired in the last 30 minutes count. Clicking one focuses the window and
 * opens its page or the schedule.
 */
export function useDesktopNotifications() {
  const { t } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const data = useNotifications().data

  useEffect(() => {
    if (!data || !user) return
    if (desktopPermission() !== 'granted' || !readDesktopPref(user.id)) return
    const muted = readMutedReminders()
    const fresh = desktopCandidates(data.items, data.server_now, readNotified(user.id))
      .filter((n) => !muted.includes(n.trigger))
      .slice(0, MAX_PER_UPDATE)
    if (fresh.length === 0) return
    rememberNotified(user.id, fresh.map((n) => n.key))
    for (const n of fresh) {
      try {
        const copy = notificationCopy(n)
        const target = targetOf(n)
        const alert = new Notification(t(copy.heading), { body: t(copy.body, { title: n.item_title }), tag: n.key, icon: ICON })
        alert.onclick = () => {
          window.focus()
          navigate(target)
          alert.close()
        }
      } catch {
        // Some browsers (Android Chrome) only allow notifications from a service worker: the bell still lists it.
      }
    }
  }, [data, user, t, navigate])
}
