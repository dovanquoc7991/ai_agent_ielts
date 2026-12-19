import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { META } from '../../test/speakingFakes'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeSpeakingAttempt } from './examFixtures'

vi.mock('./logic/release', () => ({ READING_ENABLED: true, WRITING_ENABLED: true, SPEAKING_ENABLED: true }))

const wait = { timeout: 10_000 }

function boot() {
  mockServer({
    'GET /api/v1/me': { body: { data: makeUser() } },
    'POST /api/v1/attempts/SATT1/resume': { body: { data: makeSpeakingAttempt() } },
    'GET /api/v1/attempts/SATT1/recordings': { body: { data: [], meta: META } },
  })
  renderApp('/exam/attempts/SATT1')
}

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

describe('Speaking workspace', () => {
  it('shows the first question with its part and one footer cell per part', async () => {
    boot()
    expect(await screen.findByText('Where do you live?', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Question' })).toBeInTheDocument()
    const cells = screen.getAllByRole('button', { name: /Part [123]/ })
    expect(cells.length).toBeGreaterThanOrEqual(3)
  })

  it('explains an unsupported browser instead of breaking the attempt', async () => {
    vi.stubGlobal('MediaRecorder', undefined)
    boot()
    await screen.findByText('Where do you live?', undefined, wait)
    expect(await screen.findByText(/Use a current version of Chrome/, undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Where do you live?')).toBeInTheDocument()
  })
})
