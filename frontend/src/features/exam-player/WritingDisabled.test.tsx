import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeWritingAttempt } from './examFixtures'

// The build without Writing (VITE_WRITING_ENABLED=false).
vi.mock('./logic/release', () => ({ READING_ENABLED: true, WRITING_ENABLED: false, SPEAKING_ENABLED: false }))

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1280)
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Writing switched off by VITE_WRITING_ENABLED=false', () => {
  it('keeps the "not available" notice for a Writing attempt', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'POST /api/v1/attempts/WATT1/resume': { body: { data: makeWritingAttempt() } },
    })
    renderApp('/exam/attempts/WATT1')
    expect(await screen.findByText('This question type is not available in the player yet.', undefined, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Your answer' })).toBeNull()
  })
})
