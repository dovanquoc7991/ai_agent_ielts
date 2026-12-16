import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { loaderTiming } from '../features/practice/loading/loaderContext'
import { COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION } from '../features/cookies/useCookieNotice'

// A route's first lazy import (dashboard, router graph) takes 1-2.5 s cold on a slow disk, longer than the 1 s
// default of findBy*/waitFor. Keep the wait below the 5 s test timeout so a real failure still reports an assertion.
configure({ asyncUtilTimeout: 4000 })

// The cookie notice is already answered so it does not sit over every app test; its own tests clear this.
beforeEach(() => {
  window.localStorage.setItem(COOKIE_NOTICE_KEY, JSON.stringify({ version: COOKIE_NOTICE_VERSION, choice: 'accepted', at: '2026-01-01T00:00:00.000Z' }))
})

afterEach(() => {
  cleanup()
  // A saved locale or panel state must not reach the next test.
  window.localStorage.clear()
})

// The site study-time heartbeat runs on every signed-in page: it adds a POST to every app test and can outlive the
// test that started it. Its own test restores the real hook with vi.unmock.
vi.mock('../features/progress/useSiteStudyHeartbeat', () => ({
  SITE_STUDY_HEARTBEAT_MS: 30_000,
  useSiteStudyHeartbeat: () => {},
}))

// jsdom does not implement scrollTo (used by router scroll restoration).
window.scrollTo = (() => {}) as typeof window.scrollTo

// Tests never depend on a Turnstile key from a local .env: no widget unless a test stubs one (ADR-011).
vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')

// The practice loading screen is off in tests; its own test turns it on.
loaderTiming.minMs = 0
