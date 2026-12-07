/** Browser (desktop) notifications: only while the site is open in some tab; no service worker, no Web Push. */
export const desktopSupported = (): boolean => typeof window !== 'undefined' && 'Notification' in window && typeof window.Notification === 'function'

export const desktopPermission = (): NotificationPermission | 'unsupported' => (desktopSupported() ? Notification.permission : 'unsupported')

export const DESKTOP_PREF_PREFIX = 'notifications.desktop.v1.'

/** The user's own switch for desktop notifications (this browser); on unless they turned it off. */
export function readDesktopPref(userId: number | string): boolean {
  try {
    return window.localStorage.getItem(`${DESKTOP_PREF_PREFIX}${userId}`) !== 'off'
  } catch {
    return true
  }
}

export function writeDesktopPref(userId: number | string, on: boolean): void {
  try {
    window.localStorage.setItem(`${DESKTOP_PREF_PREFIX}${userId}`, on ? 'on' : 'off')
  } catch {
    // Storage unavailable: the switch resets on reload.
  }
}
