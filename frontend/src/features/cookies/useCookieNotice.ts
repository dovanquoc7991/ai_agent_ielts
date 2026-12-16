import { useCallback, useEffect, useState } from 'react'

/** Bump the version to ask everyone again after the cookie policy changes. */
export const COOKIE_NOTICE_VERSION = 2
export const COOKIE_NOTICE_KEY = `cookie-notice.v${COOKIE_NOTICE_VERSION}`

/** Keeps the notice bar and the Settings section in step: both may be on screen at once. */
const CHANGE_EVENT = 'cookie-notice:change'

/** What the visitor chose. Anything non-essential may load only when this is `accepted`; today nothing does. */
export type CookieChoice = 'accepted' | 'rejected'

/**
 * A rejection is not stored: it lasts while the page is loaded, so the notice asks again after a reload or on the next
 * visit. Only an acceptance is remembered.
 */
let rejected = false

/** For tests: what reloading the page does. */
export function forgetRejection() {
  rejected = false
}

function readChoice(): CookieChoice | null {
  if (rejected) return 'rejected'
  try {
    const raw = window.localStorage.getItem(COOKIE_NOTICE_KEY)
    if (!raw) return null
    const stored: unknown = JSON.parse(raw)
    if (typeof stored !== 'object' || stored === null) return null
    const { version, choice } = stored as { version?: unknown; choice?: unknown }
    return version === COOKIE_NOTICE_VERSION && choice === 'accepted' ? 'accepted' : null
  } catch {
    return null
  }
}

/**
 * Only necessary storage is used today, so accepting and rejecting differ only in how long the answer is kept.
 * When storage is unavailable an acceptance lasts for this page view only.
 */
export function useCookieChoice() {
  const [choice, setChoice] = useState(readChoice)

  useEffect(() => {
    const sync = (e: Event) => setChoice((e as CustomEvent<CookieChoice>).detail)
    window.addEventListener(CHANGE_EVENT, sync)
    return () => window.removeEventListener(CHANGE_EVENT, sync)
  }, [])

  const choose = useCallback((next: CookieChoice) => {
    rejected = next === 'rejected'
    try {
      if (next === 'accepted') {
        window.localStorage.setItem(
          COOKIE_NOTICE_KEY,
          JSON.stringify({ version: COOKIE_NOTICE_VERSION, choice: next, at: new Date().toISOString() }),
        )
      } else {
        // Withdraws an earlier acceptance.
        window.localStorage.removeItem(COOKIE_NOTICE_KEY)
      }
    } catch {
      // Storage unavailable (private mode): remember for this page view only.
    }
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }))
  }, [])

  return { choice, choose }
}
