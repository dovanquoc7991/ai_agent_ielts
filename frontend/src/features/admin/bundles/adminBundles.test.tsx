import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminBundle, AdminBundleItem } from '../../../api'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../../test/helpers'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'

const wait = { timeout: 5000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const NOW = '2026-12-20T03:00:00Z'

const item = (n: number, over: Partial<AdminBundleItem> = {}): AdminBundleItem => ({
  exam_set_id: `S${n}`,
  slug: `p1-${n}`,
  title: `Reading P1 Test ${n}`,
  kind: 'PART_TEST',
  skill: 'READING',
  module: 'ACADEMIC',
  part_number: 1,
  set_status: 'PUBLISHED',
  sale_only: false,
  position: n,
  added_at: NOW,
  ...over,
})
const bundle = (over: Partial<AdminBundle> = {}): AdminBundle => ({
  id: 'B1',
  slug: 'reading-p1',
  title_en: 'Reading Part 1 pack',
  title_vi: 'Goi Reading Part 1',
  description_en: null,
  description_vi: null,
  price_amount: 199000,
  currency: 'VND',
  validity_days: 30,
  status: 'DRAFT',
  is_trial: false,
  position: 0,
  thumbnail_url: null,
  counts: { total: 1, reading: 1, listening: 0, part_tests: 1, full_tests: 0 },
  learners_active: 0,
  items: [item(1)],
  created_at: NOW,
  updated_at: NOW,
  ...over,
})
const set = (n: number) => ({ in_bundle: n === 1, sale_only: false, id: `S${n}`, slug: `p1-${n}`, title: `Reading P1 Test ${n}`, kind: 'PART_TEST', skill: 'READING', module: 'ACADEMIC', status: 'PUBLISHED', part_number: 1 })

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

describe('admin bundles list', () => {
  it('shows price 0 as Free trial and the test breakdown', async () => {
    mockServer({
      ...admin,
      'GET /api/v1/admin/exam-bundles': {
        body: listOf([
          bundle({ counts: { total: 20, reading: 20, listening: 0, part_tests: 20, full_tests: 0 }, learners_active: 4 }),
          bundle({ id: 'B2', title_en: 'Trial pack', price_amount: 0, is_trial: true, status: 'PUBLISHED', counts: { total: 2, reading: 2, listening: 0, part_tests: 2, full_tests: 0 } }),
        ]),
      },
    })
    renderApp('/admin/bundles')
    expect(await screen.findByText('20 tests', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Reading: 20')).toBeInTheDocument()
    const row = screen.getByText('Trial pack').closest('tr') as HTMLElement
    expect(within(row).getByText('Free trial')).toBeInTheDocument()
    expect(within(row).getByText('Published')).toBeInTheDocument()
  })
})

describe('admin bundle form', () => {
  it('flags price 0 as a free trial and creates the bundle with minor-unit price', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...admin,
      'POST /api/v1/admin/exam-bundles': { status: 201, body: { data: bundle({ id: 'B9', price_amount: 0 }) } },
      'GET /api/v1/admin/exam-bundles/B9': { body: { data: bundle({ id: 'B9', price_amount: 0, items: [] }) } },
      'GET /api/v1/admin/exam-sets': { body: listOf([]) },
      'GET /api/v1/admin/exam-bundles/B9/grants': { body: { data: [] } },
    })
    renderApp('/admin/bundles/new')
    await user.type(await screen.findByLabelText(/Title \(English\)/, undefined, wait), 'Trial')
    await user.type(screen.getByLabelText(/Title \(Vietnamese/), 'Dung thu')
    expect(screen.getByText('Free trial bundle: learners claim it without payment.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create bundle' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-bundles')).toBe(1), wait)
    const body = server.calls.find((c) => c.method === 'POST')?.body as Record<string, unknown>
    expect(body).toMatchObject({ title_en: 'Trial', title_vi: 'Dung thu', price_amount: 0, validity_days: 30, currency: 'VND' })
  })

  it('validates the duration before sending', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...admin })
    renderApp('/admin/bundles/new')
    await user.type(await screen.findByLabelText(/Title \(English\)/, undefined, wait), 'A')
    await user.type(screen.getByLabelText(/Title \(Vietnamese/), 'B')
    await user.clear(screen.getByLabelText(/Usage duration/))
    await user.type(screen.getByLabelText(/Usage duration/), '0')
    await user.click(screen.getByRole('button', { name: 'Create bundle' }))
    expect(await screen.findByText('Enter a whole number of days from 1 to 3650.')).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/admin/exam-bundles')).toBe(0)
  })

  it('keeps Publish disabled until the checklist passes', async () => {
    mockServer({
      ...admin,
      'GET /api/v1/admin/exam-bundles/B1': { body: { data: bundle({ items: [], counts: { total: 0, reading: 0, listening: 0, part_tests: 0, full_tests: 0 } }) } },
      'GET /api/v1/admin/exam-sets': { body: listOf([]) },
      'GET /api/v1/admin/exam-bundles/B1/grants': { body: { data: [] } },
    })
    renderApp('/admin/bundles/B1')
    expect(await screen.findByRole('button', { name: 'Publish' }, wait)).toBeDisabled()
  })

  it('publishes after confirmation when ready', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/exam-bundles/B1': { body: { data: bundle() } },
      'GET /api/v1/admin/exam-sets': { body: listOf([]) },
      'GET /api/v1/admin/exam-bundles/B1/grants': { body: { data: [] } },
      'POST /api/v1/admin/exam-bundles/B1/publish': { body: { data: bundle({ status: 'PUBLISHED' }) } },
    })
    renderApp('/admin/bundles/B1')
    const publish = await screen.findByRole('button', { name: 'Publish' }, wait)
    expect(publish).toBeEnabled()
    await user.click(publish)
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-bundles/B1/publish')).toBe(1), wait)
  })
})

describe('admin bundle test picker', () => {
  const base = () => ({
    ...admin,
    'GET /api/v1/admin/exam-bundles/B1': { body: { data: bundle({ items: [item(1)], removed_count: 2 }) } },
    'GET /api/v1/admin/exam-sets': { body: listOf([set(1), set(2), set(3)], { total: 3 }) },
    'GET /api/v1/admin/exam-bundles/B1/grants': { body: { data: [] } },
  })

  it('adds the selected tests and marks tests already in the bundle', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...base(), 'POST /api/v1/admin/exam-bundles/B1/items': { body: { data: bundle() } } })
    renderApp('/admin/bundles/B1')
    const already = await screen.findByRole('checkbox', { name: 'Select Reading P1 Test 1' }, wait)
    expect(already).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: 'Select Reading P1 Test 2' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Reading P1 Test 3' }))
    await user.click(screen.getByRole('button', { name: 'Add selected (2)' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-bundles/B1/items')).toBe(1), wait)
    const call = server.calls.find((c) => c.method === 'POST' && c.path.endsWith('/items'))
    expect(call?.body).toEqual({ exam_set_ids: ['S2', 'S3'] })
  })

  it('adds all matching tests only after confirming the count', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...base(), 'POST /api/v1/admin/exam-bundles/B1/items': { body: { data: bundle() } } })
    renderApp('/admin/bundles/B1')
    await user.click(await screen.findByRole('button', { name: 'Add all matching (3)' }, wait))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/adds 3 tests that match/)).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/admin/exam-bundles/B1/items')).toBe(0)
    await user.click(within(dialog).getByRole('button', { name: 'Add all matching (3)' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-bundles/B1/items')).toBe(1), wait)
    const call = server.calls.find((c) => c.method === 'POST' && c.path.endsWith('/items'))
    expect(call?.body).toEqual({ exam_set_ids: ['S2', 'S3'] })
  })

  it('removes a test after explaining that buyers keep access, and keeps the count of removed tests visible', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...base(), 'DELETE /api/v1/admin/exam-bundles/B1/items/S1': { body: { data: bundle() } } })
    renderApp('/admin/bundles/B1')
    await user.click(await screen.findByRole('button', { name: 'Remove Reading P1 Test 1' }, wait))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/already have this bundle keep access/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(server.count('DELETE', '/api/v1/admin/exam-bundles/B1/items/S1')).toBe(1), wait)
    expect(screen.getByText(/2 removed tests are not shown/)).toBeInTheDocument()
  })
})
