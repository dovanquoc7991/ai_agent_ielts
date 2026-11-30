import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
})

// jsdom does not implement scrollTo (used by router scroll restoration).
window.scrollTo = (() => {}) as typeof window.scrollTo

// Tests never depend on a Turnstile key from a local .env: no widget unless a test stubs one (ADR-011).
vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
