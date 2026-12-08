import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryKeys, type AdminCourse, type AdminEvent, type AdminScheduleRow } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'

const wait = { timeout: 5000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const page = (data: unknown[]) => ({ data, links: {}, meta: { current_page: 1, per_page: 15, total: data.length, last_page: 1 } })
const NOW = '2026-12-07T03:00:00Z'
const iso = (local: string) => new Date(local).toISOString()
const setDate = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

const event = (over: Partial<AdminEvent> = {}): AdminEvent => ({
  id: 'EVT00000000000000000000001',
  title: 'Open day',
  description: null,
  starts_at: iso('2026-12-20T09:00'),
  ends_at: iso('2026-12-20T11:00'),
  all_day: false,
  status: 'ACTIVE',
  created_at: NOW,
  updated_at: NOW,
  ...over,
})
const course = (over: Partial<AdminCourse> = {}): AdminCourse => ({
  id: 'CRS00000000000000000000001',
  title: 'Writing Accelerator',
  description: 'Live Task 2 classes',
  status: 'PUBLISHED',
  enrolled_count: 12,
  sessions_count: 1,
  sessions: [{ id: 5, title: 'Unit 1', starts_at: iso('2026-12-21T18:00'), ends_at: iso('2026-12-21T19:00') }],
  created_at: NOW,
  updated_at: NOW,
  ...over,
})
const examSet = (over: Record<string, unknown> = {}) => ({
  id: 'SET00000000000000000000001',
  slug: 'listening-test-1',
  title: 'Listening Test 1',
  kind: 'PART_TEST',
  skill: 'LISTENING',
  module: 'ACADEMIC',
  status: 'PUBLISHED',
  versions: [{ version: 1, status: 'PUBLISHED', published_at: NOW }],
  scheduled_start_at: null,
  scheduled_end_at: null,
  created_at: NOW,
  updated_at: NOW,
  ...over,
})

/** A cached notification feed, to see whether a write marks it stale. */
const seedFeed = (client: QueryClient) => client.setQueryData(queryKeys.notifications, null)
const feedStale = (client: QueryClient) => client.getQueryState(queryKeys.notifications)?.isInvalidated

function server(extra: Record<string, ServerReply> = {}) {
  return mockServer({ ...admin, ...extra })
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('admin schedule list', () => {
  const rows: AdminScheduleRow[] = [
    { type: 'EXAM', id: 'SET00000000000000000000001', title: 'Listening Test 1', starts_at: iso('2026-12-22T08:00'), ends_at: null, status: 'UPCOMING', extra: { skill: 'LISTENING', kind: 'PART_TEST' } },
    { type: 'COURSE', id: 'CRS00000000000000000000001', title: 'Writing Accelerator', starts_at: null, ends_at: null, status: 'PUBLISHED', extra: { sessions_count: 0, enrolled_count: 3 } },
    { type: 'EVENT', id: 'EVT00000000000000000000001', title: 'Open day', starts_at: iso('2026-12-20T09:00'), ends_at: iso('2026-12-20T11:00'), status: 'ACTIVE', extra: {} },
  ]

  it('lists exams, courses and events with type chips, times, status and edit links, and filters by type', async () => {
    const user = userEvent.setup()
    const srv = server({ 'GET /api/v1/admin/schedule': (url) => ({ body: page(url.searchParams.get('type') === 'COURSE' ? [rows[1]] : rows) }) })
    renderApp('/admin/schedule')
    expect(await screen.findByRole('heading', { level: 1, name: 'Schedule' }, wait)).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Listening Test 1' }, wait)).toHaveAttribute('href', '/admin/schedule/exam/SET00000000000000000000001')
    expect(screen.getByRole('link', { name: 'Writing Accelerator' })).toHaveAttribute('href', '/admin/schedule/course/CRS00000000000000000000001')
    expect(screen.getByRole('link', { name: 'Open day' })).toHaveAttribute('href', '/admin/schedule/event/EVT00000000000000000000001')
    expect(screen.getByText('Exam', { selector: '.badge' })).toBeInTheDocument()
    expect(screen.getByText('No sessions yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add schedule' })).toHaveAttribute('href', '/admin/schedule/new?type=event')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'COURSE')
    await waitFor(() => expect(srv.calls.some((c) => c.path.includes('/api/v1/admin/schedule?') && c.path.includes('type=COURSE'))).toBe(true))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Open day' })).toBeNull())
  })

  it('shows an empty state when nothing is scheduled', async () => {
    server({ 'GET /api/v1/admin/schedule': { body: page([]) } })
    renderApp('/admin/schedule')
    expect(await screen.findByText('Nothing scheduled yet', undefined, wait)).toBeInTheDocument()
  })

  it('shows the 403 page to a customer and never calls the admin API', async () => {
    const srv = mockServer({ 'GET /api/v1/me': { body: { data: makeUser({ role: 'CUSTOMER' }) } } })
    renderApp('/admin/schedule')
    expect(await screen.findByRole('heading', { level: 1, name: "You don't have access to this page" }, wait)).toBeInTheDocument()
    expect(srv.calls.some((c) => c.path.startsWith('/api/v1/admin'))).toBe(false)
  })
})

describe('admin schedule form', () => {
  it('creates an event: end-after-start is checked inline, times are sent as UTC instants, then the event opens', async () => {
    const user = userEvent.setup()
    const srv = server({ 'POST /api/v1/admin/events': { status: 201, body: { data: event() } }, 'GET /api/v1/admin/events/EVT00000000000000000000001': { body: { data: event() } } })
    const { router, queryClient } = renderApp('/admin/schedule/new?type=event')
    seedFeed(queryClient)
    await screen.findByRole('heading', { level: 1, name: 'Add schedule' }, wait)
    expect(screen.getByRole('button', { name: 'Event' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Audience: All learners/)).toBeInTheDocument()
    for (const chip of ['30 minutes before', '15 minutes before', 'At release or start', 'At the end']) expect(screen.getByText(chip)).toBeInTheDocument()
    expect(screen.getAllByText(/^Times are in /).length).toBeGreaterThan(0)

    await user.type(screen.getByLabelText(/^Title/), 'Open day')
    setDate(/^Start/, '2026-12-20T09:00')
    setDate(/^End/, '2026-12-20T08:00')
    expect(screen.getByText('The end must be after the start.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(srv.count('POST', '/api/v1/admin/events')).toBe(0)

    setDate(/^End/, '2026-12-20T11:00')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(srv.count('POST', '/api/v1/admin/events')).toBe(1))
    expect(srv.calls.find((c) => c.method === 'POST')?.body).toEqual({
      title: 'Open day',
      description: null,
      all_day: false,
      status: 'ACTIVE',
      starts_at: iso('2026-12-20T09:00'),
      ends_at: iso('2026-12-20T11:00'),
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/schedule/event/EVT00000000000000000000001'))
    await waitFor(() => expect(feedStale(queryClient)).toBe(true))
  })

  it('sends an all-day event midnight to midnight local', async () => {
    const user = userEvent.setup()
    const srv = server({ 'POST /api/v1/admin/events': { status: 201, body: { data: event({ all_day: true }) } } })
    renderApp('/admin/schedule/new?type=event')
    await screen.findByRole('heading', { level: 1, name: 'Add schedule' }, wait)
    await user.type(screen.getByLabelText(/^Title/), 'Holiday')
    await user.click(screen.getByRole('checkbox', { name: 'All day' }))
    setDate(/^Start date/, '2026-12-24')
    setDate(/^End date/, '2026-12-25')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(srv.count('POST', '/api/v1/admin/events')).toBe(1))
    expect(srv.calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      all_day: true,
      starts_at: new Date(2026, 11, 24).toISOString(),
      ends_at: new Date(2026, 11, 26).toISOString(),
    })
  })

  it('maps server field errors (422) onto the fields', async () => {
    const user = userEvent.setup()
    server({
      'POST /api/v1/admin/events': { status: 422, body: { message: 'Invalid', code: 'validation_failed', errors: { ends_at: ['The end must be after the start (server).'] } } },
    })
    renderApp('/admin/schedule/new?type=event')
    await screen.findByRole('heading', { level: 1, name: 'Add schedule' }, wait)
    await user.type(screen.getByLabelText(/^Title/), 'Open day')
    setDate(/^Start/, '2026-12-20T09:00')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('The end must be after the start (server).')).toBeInTheDocument()
    expect(screen.getByText('Could not save. Check the highlighted fields.')).toBeInTheDocument()
  })

  it('creates a course with sessions (rows without ids), checking every row', async () => {
    const user = userEvent.setup()
    const srv = server({ 'POST /api/v1/admin/courses': { status: 201, body: { data: course({ id: 'CRS00000000000000000000009' }) } } })
    const { queryClient } = renderApp('/admin/schedule/new?type=event')
    seedFeed(queryClient)
    await screen.findByRole('heading', { level: 1, name: 'Add schedule' }, wait)
    await user.click(screen.getByRole('button', { name: 'Course' }))
    expect(screen.getByText(/Audience: Enrolled learners/)).toBeInTheDocument()
    expect(screen.getByText('The sessions are added to the calendar of enrolled learners automatically.')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^Title/), 'Speaking Club')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'PUBLISHED')
    await user.click(screen.getByRole('button', { name: 'Add session' }))
    await user.click(screen.getByRole('button', { name: 'Add session' }))
    await user.type(screen.getByLabelText('Session 1 title'), 'Week 1')
    setDate('Session 1 start', '2026-12-22T18:00')
    setDate('Session 1 end', '2026-12-22T19:00')
    await user.type(screen.getByLabelText('Session 2 title'), 'Week 2')
    setDate('Session 2 start', '2026-12-29T18:00')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Enter the end.')).toBeInTheDocument()
    expect(srv.count('POST', '/api/v1/admin/courses')).toBe(0)

    setDate('Session 2 end', '2026-12-29T19:00')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(srv.count('POST', '/api/v1/admin/courses')).toBe(1))
    expect(srv.calls.find((c) => c.method === 'POST')?.body).toEqual({
      title: 'Speaking Club',
      description: null,
      status: 'PUBLISHED',
      sessions: [
        { title: 'Week 1', starts_at: iso('2026-12-22T18:00'), ends_at: iso('2026-12-22T19:00') },
        { title: 'Week 2', starts_at: iso('2026-12-29T18:00'), ends_at: iso('2026-12-29T19:00') },
      ],
    })
    await waitFor(() => expect(feedStale(queryClient)).toBe(true))
  })

  it('edits a course: shows the enrolled count, keeps session ids, removes a row, and deletes after confirming', async () => {
    const user = userEvent.setup()
    const srv = server({
      'GET /api/v1/admin/courses/CRS00000000000000000000001': { body: { data: course({ sessions_count: 2, sessions: [...course().sessions, { id: 6, title: 'Unit 2', starts_at: iso('2026-12-28T18:00'), ends_at: iso('2026-12-28T19:00') }] }) } },
      'PATCH /api/v1/admin/courses/CRS00000000000000000000001': { body: { data: course({ updated_at: '2026-12-07T04:00:00Z' }) } },
      'DELETE /api/v1/admin/courses/CRS00000000000000000000001': { status: 204 },
      'GET /api/v1/admin/schedule': { body: page([]) },
    })
    const { router, queryClient } = renderApp('/admin/schedule/course/CRS00000000000000000000001')
    seedFeed(queryClient)
    expect(await screen.findByText('12 learners enrolled', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Event' })).toBeDisabled()
    expect(screen.getByLabelText('Session 1 title')).toHaveValue('Unit 1')
    await user.click(screen.getByRole('button', { name: 'Remove session 2' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(srv.count('PATCH', '/api/v1/admin/courses/CRS00000000000000000000001')).toBe(1))
    const patch = srv.calls.find((c) => c.method === 'PATCH')?.body as { sessions: unknown[] } | undefined
    expect(patch?.sessions).toEqual([
      { id: 5, title: 'Unit 1', starts_at: iso('2026-12-21T18:00'), ends_at: iso('2026-12-21T19:00') },
    ])
    await waitFor(() => expect(feedStale(queryClient)).toBe(true))
    seedFeed(queryClient)

    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this course?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(srv.count('DELETE', '/api/v1/admin/courses/CRS00000000000000000000001')).toBe(1))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/schedule'))
    await waitFor(() => expect(feedStale(queryClient)).toBe(true))
  })

  it('schedules a published exam set with a release time', async () => {
    const user = userEvent.setup()
    const srv = server({
      'GET /api/v1/admin/exam-sets': (url) => ({ body: page(url.searchParams.get('status') === 'PUBLISHED' ? [examSet()] : []) }),
      'PUT /api/v1/admin/exam-sets/SET00000000000000000000001/schedule': { body: { data: examSet({ scheduled_start_at: iso('2026-12-22T08:00') }) } },
      'GET /api/v1/admin/exam-sets/SET00000000000000000000001': { body: { data: examSet({ scheduled_start_at: iso('2026-12-22T08:00') }) } },
    })
    const { router, queryClient } = renderApp('/admin/schedule/new?type=exam')
    seedFeed(queryClient)
    await screen.findByRole('heading', { level: 1, name: 'Add schedule' }, wait)
    expect(screen.getByText(/The exam opens for learners from the release time/)).toBeInTheDocument()
    const select = await screen.findByRole('combobox', { name: /Exam set/ })
    await waitFor(() => expect(within(select).getByRole('option', { name: 'Listening Test 1 · Part test' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Choose an exam set.')).toBeInTheDocument()
    await user.selectOptions(select, 'SET00000000000000000000001')
    setDate(/^Release/, '2026-12-22T08:00')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(srv.count('PUT', '/api/v1/admin/exam-sets/SET00000000000000000000001/schedule')).toBe(1))
    expect(srv.calls.find((c) => c.method === 'PUT')?.body).toEqual({ scheduled_start_at: iso('2026-12-22T08:00'), scheduled_end_at: null })
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/schedule/exam/SET00000000000000000000001'))
    await waitFor(() => expect(feedStale(queryClient)).toBe(true))
  })

  it('removes an exam schedule after confirming (both values cleared)', async () => {
    const user = userEvent.setup()
    const scheduled = examSet({ scheduled_start_at: iso('2026-12-22T08:00'), scheduled_end_at: iso('2026-12-23T08:00') })
    const srv = server({
      'GET /api/v1/admin/exam-sets/SET00000000000000000000001': { body: { data: scheduled } },
      'GET /api/v1/admin/exam-sets': { body: page([scheduled]) },
      'PUT /api/v1/admin/exam-sets/SET00000000000000000000001/schedule': { body: { data: examSet() } },
      'GET /api/v1/admin/schedule': { body: page([]) },
    })
    const { router, queryClient } = renderApp('/admin/schedule/exam/SET00000000000000000000001')
    seedFeed(queryClient)
    expect(await screen.findByLabelText(/^Release/, undefined, wait)).toHaveValue('2026-12-22T08:00')
    expect(screen.getByRole('combobox', { name: /Exam set/ })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Remove schedule' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove this exam schedule?' })
    await user.click(within(dialog).getByRole('button', { name: 'Remove schedule' }))
    await waitFor(() => expect(srv.calls.find((c) => c.method === 'PUT')?.body).toEqual({ scheduled_start_at: null, scheduled_end_at: null }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/schedule'))
    await waitFor(() => expect(feedStale(queryClient)).toBe(true))
  })

  it('deletes an event after confirming', async () => {
    const user = userEvent.setup()
    const srv = server({
      'GET /api/v1/admin/events/EVT00000000000000000000001': { body: { data: event() } },
      'DELETE /api/v1/admin/events/EVT00000000000000000000001': { status: 204 },
      'GET /api/v1/admin/schedule': { body: page([]) },
    })
    const { queryClient } = renderApp('/admin/schedule/event/EVT00000000000000000000001')
    seedFeed(queryClient)
    expect(await screen.findByLabelText(/^Title/, undefined, wait)).toHaveValue('Open day')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this event?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(srv.count('DELETE', '/api/v1/admin/events/EVT00000000000000000000001')).toBe(1))
    await waitFor(() => expect(feedStale(queryClient)).toBe(true))
  })
})
