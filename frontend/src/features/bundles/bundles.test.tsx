import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MyBundle, StudentBundle } from '../../api'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeExam } from '../exam-player/examFixtures'

const wait = { timeout: 5000 }
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const EXPIRES = '2027-01-20T12:00:00Z'

const bundle = (over: Partial<StudentBundle> = {}): StudentBundle => ({
  id: 'B1',
  slug: 'reading-part-1',
  title_en: 'Reading Part 1 pack',
  title_vi: 'Goi Reading Part 1',
  description_en: 'Practice Part 1',
  description_vi: null,
  thumbnail_url: null,
  price_amount: 199000,
  currency: 'VND',
  validity_days: 30,
  is_trial: false,
  tests_count: 20,
  counts: { reading: 20, listening: 0, part_tests: 20, full_tests: 0 },
  sample_titles: ['Reading Test A Part 1'],
  owned: false,
  expires_at: null,
  can_claim_trial: false,
  items: [{ exam_set_id: 'S1', slug: 'a', title: 'Reading Test A Part 1', kind: 'PART_TEST', skill: 'READING', part_number: 1 }],
  ...over,
})
const trial = bundle({
  id: 'B2',
  slug: 'free-trial',
  title_en: 'Free trial pack',
  price_amount: 0,
  is_trial: true,
  tests_count: 3,
  counts: { reading: 3, listening: 0, part_tests: 3, full_tests: 0 },
  can_claim_trial: true,
})
const summary = (b: StudentBundle) => ({
  id: b.id,
  slug: b.slug,
  title_en: b.title_en,
  title_vi: b.title_vi,
  thumbnail_url: null,
  price_amount: b.price_amount,
  currency: b.currency,
  validity_days: b.validity_days,
  is_trial: b.is_trial,
})
const mine = (b: StudentBundle, over: Partial<MyBundle> = {}): MyBundle => ({
  grant_id: 7,
  source: 'TRIAL',
  status: 'ACTIVE',
  starts_at: '2026-12-01T00:00:00Z',
  expires_at: EXPIRES,
  revoked_at: null,
  tests_count: 3,
  bundle: summary(b),
  ...over,
})

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1280)
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  resetViewport()
  vi.unstubAllGlobals()
})

describe('test packages shop', () => {
  it('lists bundles with counts, duration, price, Free trial and the owned badge', async () => {
    mockServer({
      ...me,
      'GET /api/v1/bundles': { body: { data: [bundle({ owned: true, expires_at: EXPIRES }), trial] } },
    })
    renderApp('/dashboard/bundles')
    const paid = await screen.findByRole('article', { name: 'Reading Part 1 pack' }, wait)
    expect(within(paid).getByText('20 tests')).toBeInTheDocument()
    expect(within(paid).getByText('Reading: 20')).toBeInTheDocument()
    expect(within(paid).getByText('30 days')).toBeInTheDocument()
    expect(within(paid).getByText(/Owned until/)).toBeInTheDocument()
    const free = screen.getByRole('article', { name: 'Free trial pack' })
    expect(within(free).getAllByText('Free trial').length).toBeGreaterThan(0)
    expect(within(free).getByText('3 tests')).toBeInTheDocument()
  })

  it('shows an empty state when nothing is published', async () => {
    mockServer({ ...me, 'GET /api/v1/bundles': { body: { data: [] } } })
    renderApp('/dashboard/bundles')
    expect(await screen.findByText('No packages available yet', undefined, wait)).toBeInTheDocument()
  })

  it('claims a free trial without payment and links to the tests', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...me,
      'GET /api/v1/bundles/free-trial': { body: { data: trial } },
      'POST /api/v1/bundles/free-trial/claim': { status: 201, body: { data: mine(trial) } },
    })
    renderApp('/dashboard/bundles/free-trial')
    await user.click(await screen.findByRole('button', { name: 'Start free trial' }, wait))
    expect(await screen.findByText('Free trial started', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to the tests' })).toHaveAttribute('href', '/dashboard/exams')
    expect(server.count('POST', '/api/v1/bundles/free-trial/claim')).toBe(1)
  })

  it('does not offer a trial that was already used', async () => {
    mockServer({ ...me, 'GET /api/v1/bundles/free-trial': { body: { data: { ...trial, can_claim_trial: false } } } })
    renderApp('/dashboard/bundles/free-trial')
    expect(await screen.findByText('You have already used the free trial of this package.', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start free trial' })).toBeNull()
  })

  it('shows the owned state instead of a buy button', async () => {
    mockServer({ ...me, 'GET /api/v1/bundles/reading-part-1': { body: { data: bundle({ owned: true, expires_at: EXPIRES }) } } })
    renderApp('/dashboard/bundles/reading-part-1')
    expect(await screen.findByText(/You have access until/, undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Buy' })).toBeNull()
    expect(screen.getByText('Reading Test A Part 1')).toBeInTheDocument()
    expect(screen.getByText('1 Reading Part 1 tests')).toBeInTheDocument()
  })

  it('explains that online payment is not available when the backend answers 503', async () => {
    const user = userEvent.setup()
    mockServer({
      ...me,
      'GET /api/v1/bundles/reading-part-1': { body: { data: bundle() } },
      'POST /api/v1/bundles/reading-part-1/purchase': {
        status: 503,
        body: { message: 'Payments are unavailable.', code: 'service_unavailable', reason: 'payment_provider_unavailable' },
      },
    })
    renderApp('/dashboard/bundles/reading-part-1')
    await user.click(await screen.findByRole('button', { name: 'Buy' }, wait))
    expect(await screen.findByText('Online payment is not available yet', undefined, wait)).toBeInTheDocument()
  })

  it('lists active and ended packages with their expiry', async () => {
    mockServer({
      ...me,
      'GET /api/v1/me/bundles': {
        body: {
          data: [
            mine(bundle()),
            mine(trial, { grant_id: 8, source: 'ADMIN', status: 'EXPIRED', expires_at: '2026-11-01T12:00:00Z' }),
          ],
        },
      },
    })
    renderApp('/dashboard/my-bundles')
    const active = await screen.findByRole('article', { name: 'Reading Part 1 pack' }, wait)
    expect(within(active).getByText('Active')).toBeInTheDocument()
    const ended = screen.getByRole('article', { name: 'Free trial pack' })
    expect(within(ended).getByText('Expired')).toBeInTheDocument()
    expect(within(ended).getByText(/Expired on/)).toBeInTheDocument()
  })
})

describe('exam catalog lock', () => {
  it('shows a lock and a link to the bundle for a sale-only test', async () => {
    mockServer({
      ...me,
      'GET /api/v1/exams': {
        body: listOf([
          makeExam({
            id: 'EX9',
            slug: 'sale-only',
            title: 'Sale only test',
            sale_only: true,
            access: { allowed: false, reason: 'bundle_required' },
            bundle_required: {
              bundles: [{ id: 'B1', slug: 'reading-part-1', title_en: 'Reading Part 1 pack', title_vi: 'Goi', price_amount: 199000, currency: 'VND', is_trial: false }],
            },
          }),
        ]),
      },
    })
    renderApp('/dashboard/exams')
    const card = await screen.findByRole('article', { name: 'Sale only test' }, wait)
    expect(within(card).getByText('Package only')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Get it in Reading Part 1 pack' })).toHaveAttribute('href', '/dashboard/bundles/reading-part-1')
    await waitFor(() => expect(within(card).queryByText('Monthly limit reached')).toBeNull())
  })
})
