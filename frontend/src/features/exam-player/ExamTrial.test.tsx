import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeExam, makeExamDetail, makeReadingDetail } from './examFixtures'

const wait = { timeout: 10_000 }
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const trialAccess = { allowed: true, feature_key: 'listening', cost: 1, via: 'TRIAL' as const, trial_remaining: 2, trial_total: 3 }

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

describe('free trial in the catalog', () => {
  it('shows the trial badge on a trial card and a per-skill summary in the header; a package card gets nothing new', async () => {
    mockServer({
      ...me,
      'GET /api/v1/exams': {
        body: listOf([
          makeExam({ access: trialAccess }),
          makeExam({ id: 'EX2', slug: 'p2', title: 'Package Test', access: { allowed: true, feature_key: 'listening', cost: 1, via: 'PACKAGE', trial_remaining: 2, trial_total: 3 } }),
        ]),
      },
    })
    renderApp('/dashboard/exams')
    const card = (await screen.findByRole('article', { name: 'Listening Test 1' }, wait)) as HTMLElement
    expect(within(card).getByText('Free trial: 2 of 3 left')).toBeInTheDocument()
    expect(within(screen.getByRole('article', { name: 'Package Test' })).queryByText(/Free trial/)).toBeNull()
    expect(screen.getByText('Free trial, Listening: 2 of 3 attempts left')).toBeInTheDocument()
  })

  it('tolerates responses without the new fields (no badge, no summary)', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': { body: listOf([makeExam()]) } })
    renderApp('/dashboard/exams')
    await screen.findByText('Listening Test 1', undefined, wait)
    expect(screen.queryByText(/Free trial/)).toBeNull()
    expect(screen.queryByRole('link', { name: 'See packages' })).toBeNull()
  })

  it('shows the trial without counts when only via is known', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': { body: listOf([makeExam({ access: { allowed: true, feature_key: 'listening', cost: 1, via: 'TRIAL' } })]) } })
    renderApp('/dashboard/exams')
    expect(await screen.findByText('Free trial', undefined, wait)).toBeInTheDocument()
  })
})

describe('free trial on the detail page', () => {
  const open = (slug: string) => renderApp(`/dashboard/exams/${slug}`)

  it('shows the remaining attempts, the start note and a packages link', async () => {
    mockServer({ ...me, 'GET /api/v1/exams/listening-test-1': { body: { data: makeExamDetail({ access: trialAccess }) } } })
    open('listening-test-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Listening Test 1' }, wait)).toBeInTheDocument()
    expect(screen.getByText('Free trial: 2 of 3 left')).toBeInTheDocument()
    expect(screen.getByText(/uses 1 of your free trial attempts/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See packages' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByText(/test credits/i)).toBeNull()
  })

  it('exhausted trial: the buy CTA names the skill and there is no Start', async () => {
    mockServer({
      ...me,
      'GET /api/v1/exams/reading-test-1': {
        body: { data: makeReadingDetail({ access: { allowed: false, feature_key: 'reading', cost: 1, via: null, trial_remaining: 0, trial_total: 3 } }) },
      },
    })
    open('reading-test-1')
    expect(await screen.findByText('You have used all 3 free attempts for Reading', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Buy a package' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
    expect(screen.queryByText('A package is required')).toBeNull()
    // The access fact must not claim the exam is included in a package.
    expect(screen.getByText('Free trial: 0 of 3 left')).toBeInTheDocument()
    expect(screen.queryByText('Included in your package')).toBeNull()
  })

  it('a blocked exam without trial data keeps the existing package-required alert', async () => {
    mockServer({ ...me, 'GET /api/v1/exams/listening-test-1': { body: { data: makeExamDetail({ access: { allowed: false, feature_key: 'listening', cost: 1 } }) } } })
    open('listening-test-1')
    expect(await screen.findByText('A package is required', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View packages' })).toBeInTheDocument()
  })

  it('paid access is unchanged: credits line and cost note, no trial text', async () => {
    mockServer({
      ...me,
      'GET /api/v1/exams/listening-test-1': {
        body: { data: makeExamDetail({ access: { allowed: true, feature_key: 'listening', cost: 1, via: 'PACKAGE', trial_remaining: 2, trial_total: 3 } }) },
      },
    })
    open('listening-test-1')
    await screen.findByRole('heading', { level: 1, name: 'Listening Test 1' }, wait)
    expect(screen.getByText('Test credits needed: 1')).toBeInTheDocument()
    expect(screen.queryByText(/free trial/i)).toBeNull()
  })
})
