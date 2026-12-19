import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeSpeakingAttempt } from './examFixtures'

// The build without Speaking (VITE_SPEAKING_ENABLED=false).
vi.mock('./logic/release', () => ({ READING_ENABLED: true, WRITING_ENABLED: true, SPEAKING_ENABLED: false }))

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
})

describe('Speaking switched off by VITE_SPEAKING_ENABLED=false', () => {
  it('keeps the "not available" notice for a Speaking attempt', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'POST /api/v1/attempts/SATT1/resume': { body: { data: makeSpeakingAttempt() } },
    })
    renderApp('/exam/attempts/SATT1')
    expect(await screen.findByText('This question type is not available in the player yet.', undefined, { timeout: 10_000 })).toBeInTheDocument()
  })
})
