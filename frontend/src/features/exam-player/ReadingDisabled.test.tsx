import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeExam, makeReadingAttempt } from './examFixtures'

// The Listening-only build (VITE_READING_ENABLED=false and VITE_WRITING_ENABLED=false).
vi.mock('./logic/release', () => ({ READING_ENABLED: false, WRITING_ENABLED: false, SPEAKING_ENABLED: false }))

const wait = { timeout: 10_000 }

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

describe('Reading switched off by VITE_READING_ENABLED=false', () => {
  it('shows no skill tabs in the catalog and always asks for Listening, even with ?skill=READING', async () => {
    const asked: string[] = []
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/exams': (url) => {
        asked.push(url.searchParams.get('skill') ?? '')
        return { body: listOf([makeExam()]) }
      },
    })
    renderApp('/dashboard/exams?skill=READING')
    expect(await screen.findByText('Listening Test 1', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(new Set(asked)).toEqual(new Set(['LISTENING']))
  })

  it('keeps the "not available" notice for a Reading attempt', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'POST /api/v1/attempts/RATT1/resume': { body: { data: makeReadingAttempt() } },
    })
    renderApp('/exam/attempts/RATT1')
    expect(await screen.findByText('This question type is not available in the player yet.', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('separator')).toBeNull()
  })
})
