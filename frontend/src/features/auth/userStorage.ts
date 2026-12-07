/**
 * Browser storage bound to the signed-in user, cleared on logout and when the session expires so nothing carries over
 * to the next account on a shared device.
 */
const USER_PREFIXES = [
  'notifications.desktop.v1.',
  'notifications.notified.v1.',
  // Legacy key of the removed in-page popups.
  'notifications.shown.v1.',
  // Per-user quota banner dismissal, and the old shared key.
  'quota-banner-dismissed',
]

export function clearUserStorage(): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (USER_PREFIXES.some((prefix) => key.startsWith(prefix))) window.localStorage.removeItem(key)
    }
  } catch {
    // Storage unavailable: nothing to clear.
  }
}
