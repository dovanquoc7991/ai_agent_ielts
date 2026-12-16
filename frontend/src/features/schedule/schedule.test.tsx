import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Course, ScheduleItem, StudySessionItem } from '../../api'
import { translate } from '../../i18n/translate'
import type { MessageKey } from '../../i18n/types'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { startOfCalendarWeek, toCalendarEvent, toStudySession, toStudySessionBody, weekRange } from './scheduleData'

const wait = { timeout: 5000 }
const viText = (key: MessageKey) => translate('vi', key)

/** Today at a local time, as an ISO instant. */
function todayAt(hour: number, minute = 0, addDays = 0) {
  const d = new Date()
  d.setDate(d.getDate() + addDays)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString()

function item(over: Partial<ScheduleItem>): ScheduleItem {
  return { id: 'event:1', kind: 'event', ref_id: '1', title: 'Item', description: null, starts_at: todayAt(10), ends_at: todayAt(11), all_day: false, link: null, ...over }
}

function page(schedule: ServerReply, extra: Record<string, ServerReply> = {}) {
  return mockServer({
    'GET /api/v1/me': { body: { data: makeUser() } },
    'GET /api/v1/me/schedule': schedule,
    'GET /api/v1/me/study-sessions': { body: { data: [] } },
    ...extra,
  })
}
const rail = () => document.querySelector<HTMLElement>('.dash__rail')!
const summaryCount = (label: string) => screen.getByText(label).closest('.schedule-summary-card')!.querySelector('strong')!.textContent

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
})
afterEach(() => {
  window.localStorage.clear()
  resetViewport()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('schedule data', () => {
  it('places server items in the browser time zone and asks for the visible Monday-Sunday week', () => {
    const event = toCalendarEvent(item({ starts_at: todayAt(9, 30), ends_at: todayAt(10, 15) }))
    expect(event).toMatchObject({ startTime: '09:30', endTime: '10:15', kind: 'event' })
    // No end: a 30-minute block.
    expect(toCalendarEvent(item({ starts_at: todayAt(14), ends_at: null })).endTime).toBe('14:30')
    const monday = startOfCalendarWeek(new Date())
    const { from, to } = weekRange(monday)
    expect(new Date(to).getTime() - new Date(from).getTime()).toBeGreaterThanOrEqual(6.9 * 86_400_000)
    expect(new Date(from).getDay()).toBe(1)
  })

  it('maps study sessions between the API (UTC instants) and the calendar (local date and times)', () => {
    const body = toStudySessionBody({ title: '  Writing  ', date: '2026-12-09', startTime: '09:00', endTime: '10:30', notes: ' ' })
    expect(body).toEqual({ title: 'Writing', starts_at: new Date(2026, 11, 9, 9, 0).toISOString(), ends_at: new Date(2026, 11, 9, 10, 30).toISOString() })
    expect(body.starts_at).toMatch(/Z$/)
    const session = toStudySession({ id: 's1', title: 'Writing', starts_at: body.starts_at, ends_at: body.ends_at, notes: null })
    expect(session).toEqual({ id: 's1', kind: 'study', title: 'Writing', date: '2026-12-09', startTime: '09:00', endTime: '10:30', notes: '' })
  })
})

describe('My schedule page', () => {
  it('uses the requested Vietnamese labels for weekly study and course cards', async () => {
    localStorage.setItem('locale', 'vi')
    page({ body: { data: [] } })
    renderApp('/dashboard/schedule')

    await screen.findByRole('heading', { level: 1, name: 'Lịch học của tôi' }, wait)
    expect(summaryCount('Lịch học trong tuần')).toBe('0')
    expect(summaryCount('Khoá học trong tuần')).toBe('0')
  })

  it('starts empty with no sample data: zero counts for every kind, no remind-me option', async () => {
    const user = userEvent.setup()
    const server = page({ body: { data: [] } })
    renderApp('/dashboard/schedule')
    await screen.findByRole('heading', { level: 1, name: 'My Schedule' }, wait)
    await waitFor(() => expect(server.count('GET', '/api/v1/me/schedule')).toBeGreaterThan(0))
    const asked = server.calls.find((c) => c.path.startsWith('/api/v1/me/schedule?'))!
    const range = weekRange(startOfCalendarWeek(new Date()))
    expect(asked.path).toContain(`from=${encodeURIComponent(range.from)}`)
    expect(asked.path).toContain(`to=${encodeURIComponent(range.to)}`)
    for (const label of ['Study sessions this week', 'Tests this week', 'Course sessions this week', 'Events this week']) expect(summaryCount(label)).toBe('0')
    expect(screen.queryByText('Sample data')).toBeNull()
    expect(await screen.findByText('Nothing scheduled this week. Add a study session to plan your week.')).toBeInTheDocument()
    expect(within(screen.getByRole('combobox', { name: 'Filter calendar' })).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'All events',
      'My study',
      'Tests',
      'Courses',
      'Events',
    ])
    await user.click(screen.getByRole('button', { name: 'Add schedule' }))
    expect(screen.queryByRole('checkbox', { name: /Remind me/ })).toBeNull()
  })

  it('shows this week\'s server items, counts them by kind, and opens a read-only detail with a link to the test', async () => {
    const user = userEvent.setup()
    page({
      body: {
        data: [
          item({ id: 'exam:7', kind: 'exam', title: 'Listening Test 1', starts_at: todayAt(10), ends_at: todayAt(11), link: '/dashboard/exams/listening-test-1', description: 'Opens for everyone.' }),
          item({ id: 'session:3', kind: 'course', title: 'Writing class', starts_at: todayAt(14), ends_at: todayAt(15) }),
          item({ id: 'event:2', kind: 'event', title: 'Open day', starts_at: todayAt(0), ends_at: null, all_day: true }),
        ],
      },
    })
    renderApp('/dashboard/schedule')
    const exam = await screen.findByRole('button', { name: /^Listening Test 1,/ }, wait)
    expect(summaryCount('Tests this week')).toBe('1')
    expect(summaryCount('Course sessions this week')).toBe('1')
    expect(summaryCount('Events this week')).toBe('1')
    expect(summaryCount('Study sessions this week')).toBe('0')
    expect(screen.getByRole('button', { name: /^Writing class,/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open day' })).toHaveClass('schedule-allday-chip--event')

    await user.click(exam)
    const dialog = await screen.findByRole('dialog', { name: 'Listening Test 1' })
    expect(within(dialog).getByText('Test')).toBeInTheDocument()
    expect(within(dialog).getByText('Opens for everyone.')).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Open the test' })).toHaveAttribute('href', '/dashboard/exams/listening-test-1')
    // Server items are read-only: no edit form.
    expect(within(dialog).queryByRole('textbox')).toBeNull()
  })

  it('offers no link button for an item whose link is not an in-app path', async () => {
    const user = userEvent.setup()
    page({ body: { data: [item({ id: 'event:9', kind: 'event', title: 'Odd event', starts_at: todayAt(10), ends_at: todayAt(11), link: 'https://evil.example' })] } })
    renderApp('/dashboard/schedule')
    await user.click(await screen.findByRole('button', { name: /^Odd event,/ }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Odd event' })
    expect(within(dialog).queryByRole('link')).toBeNull()
  })

  it('shows an error with retry when the schedule cannot be loaded, and still lets the learner add sessions', async () => {
    page({ status: 500, body: { message: 'x', code: 'server_error' } })
    renderApp('/dashboard/schedule')
    expect(await screen.findByRole('button', { name: /try again/i }, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add schedule' })).toBeEnabled()
  })
})

describe('personal study sessions on the server', () => {
  it('reads the week, then adds, edits and deletes a session through the API', async () => {
    const user = userEvent.setup()
    let sessions: StudySessionItem[] = []
    const server = page(
      { body: { data: [] } },
      {
        'GET /api/v1/me/study-sessions': () => ({ body: { data: sessions } }),
        'POST /api/v1/me/study-sessions': (_url, init) => {
          const body = JSON.parse(String(init?.body)) as Omit<StudySessionItem, 'id'>
          sessions = [...sessions, { id: 'ss_1', ...body, notes: body.notes ?? null }]
          return { status: 201, body: { data: sessions[0] } }
        },
        'PATCH /api/v1/me/study-sessions/ss_1': (_url, init) => {
          const patch = JSON.parse(String(init?.body)) as Partial<StudySessionItem>
          sessions = sessions.map((x) => ({ ...x, ...patch }))
          return { body: { data: sessions[0] } }
        },
        'DELETE /api/v1/me/study-sessions/ss_1': () => {
          sessions = []
          return { status: 204 }
        },
      },
    )
    renderApp('/dashboard/schedule')
    await screen.findByRole('heading', { level: 1, name: 'My Schedule' }, wait)
    await waitFor(() => expect(server.count('GET', '/api/v1/me/study-sessions')).toBeGreaterThan(0))
    const range = weekRange(startOfCalendarWeek(new Date()))
    const asked = server.calls.find((c) => c.path.startsWith('/api/v1/me/study-sessions?'))!
    expect(asked.path).toContain(`from=${encodeURIComponent(range.from)}`)
    expect(asked.path).toContain(`to=${encodeURIComponent(range.to)}`)

    await user.click(screen.getByRole('button', { name: 'Add schedule' }))
    await user.type(screen.getByRole('textbox', { name: 'Session name' }), 'Custom session')
    await user.click(screen.getByRole('button', { name: 'Save session' }))
    const saved = await screen.findByRole('button', { name: /^Custom session,/ }, wait)
    const created = server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/me/study-sessions')!
    expect(created.body).toMatchObject({ title: 'Custom session' })
    expect((created.body as { starts_at: string }).starts_at).toMatch(/Z$/)
    expect(created.body).not.toHaveProperty('notes')
    expect(summaryCount('Study sessions this week')).toBe('1')
    expect(Object.keys(localStorage).filter((key) => !key.startsWith('cookie-notice'))).toEqual([])

    await user.click(saved)
    const editInput = screen.getByRole('textbox', { name: 'Session name' })
    await user.clear(editInput)
    await user.type(editInput, 'Updated session')
    await user.click(screen.getByRole('button', { name: 'Save session' }))
    await screen.findByRole('button', { name: /^Updated session,/ }, wait)
    expect(server.calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({ title: 'Updated session', notes: '' })

    await user.click(screen.getByRole('button', { name: /^Updated session,/ }))
    await user.click(screen.getByRole('button', { name: 'Delete session' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this study session?' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete session' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Updated session,/ })).toBeNull())
    expect(server.count('DELETE', '/api/v1/me/study-sessions/ss_1')).toBe(1)
  })

  it('keeps the form open with an error when saving fails', async () => {
    const user = userEvent.setup()
    page({ body: { data: [] } }, { 'POST /api/v1/me/study-sessions': { status: 500, body: { message: 'x', code: 'server_error' } } })
    renderApp('/dashboard/schedule')
    await user.click(await screen.findByRole('button', { name: 'Add schedule' }, wait))
    await user.type(screen.getByRole('textbox', { name: 'Session name' }), 'Custom session')
    await user.click(screen.getByRole('button', { name: 'Save session' }))
    expect(await screen.findByText('The session could not be saved. Please try again.')).toHaveAttribute('role', 'alert')
    expect(screen.getByRole('textbox', { name: 'Session name' })).toBeInTheDocument()
  })

  const NOTIFICATIONS = '/api/v1/me/notifications'
  const emptyFeed = { body: { data: { unread_count: 0, server_now: new Date().toISOString(), next_trigger_at: null, items: [] } } }

  it('reads the notifications again after adding, editing and deleting a session', async () => {
    const user = userEvent.setup()
    let sessions: StudySessionItem[] = []
    const session = { id: 'ss_1', title: 'Custom session', starts_at: todayAt(9), ends_at: todayAt(10), notes: null }
    const server = page(
      { body: { data: [] } },
      {
        [`GET ${NOTIFICATIONS}`]: emptyFeed,
        'GET /api/v1/me/study-sessions': () => ({ body: { data: sessions } }),
        'POST /api/v1/me/study-sessions': () => {
          sessions = [session]
          return { status: 201, body: { data: session } }
        },
        'PATCH /api/v1/me/study-sessions/ss_1': { body: { data: session } },
        'DELETE /api/v1/me/study-sessions/ss_1': () => {
          sessions = []
          return { status: 204 }
        },
      },
    )
    renderApp('/dashboard/schedule')
    await waitFor(() => expect(server.count('GET', NOTIFICATIONS)).toBeGreaterThan(0), wait)
    let before = server.count('GET', NOTIFICATIONS)

    await user.click(screen.getByRole('button', { name: 'Add schedule' }))
    await user.type(screen.getByRole('textbox', { name: 'Session name' }), 'Custom session')
    await user.click(screen.getByRole('button', { name: 'Save session' }))
    await waitFor(() => expect(server.count('GET', NOTIFICATIONS)).toBeGreaterThan(before))

    before = server.count('GET', NOTIFICATIONS)
    await user.click(await screen.findByRole('button', { name: /^Custom session,/ }, wait))
    await user.click(screen.getByRole('button', { name: 'Save session' }))
    await waitFor(() => expect(server.count('GET', NOTIFICATIONS)).toBeGreaterThan(before))

    before = server.count('GET', NOTIFICATIONS)
    await user.click(await screen.findByRole('button', { name: /^Custom session,/ }))
    await user.click(screen.getByRole('button', { name: 'Delete session' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this study session?' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete session' }))
    await waitFor(() => expect(server.count('GET', NOTIFICATIONS)).toBeGreaterThan(before))
  })

  const refusal = (startsAt: string, endsAt: string) => ({
    status: 422,
    body: {
      message: 'Overlap',
      code: 'validation_failed',
      reason: 'schedule_conflict',
      conflict: { kind: 'course', title: 'Writing class', starts_at: startsAt, ends_at: endsAt },
      request_id: 'req-1',
    },
  })
  const clock = (locale: string, iso: string, withDate = false) =>
    new Intl.DateTimeFormat(locale, { ...(withDate && { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

  it.each([
    ['en', 'Add schedule', 'Session name', 'Save session', 'Start time', 'End time'],
    ['vi', viText('schedulePage.addSchedule'), viText('schedulePage.form.sessionName'), viText('schedulePage.form.save'), viText('schedulePage.form.startTime'), viText('schedulePage.form.endTime')],
  ])('keeps the dialog open with the overlap on the time fields (%s), and clears it when the time changes', async (locale, add, name, save, startLabel, endLabel) => {
    localStorage.setItem('locale', locale)
    const user = userEvent.setup()
    // The form defaults to today.
    const [from, to] = [todayAt(9, 30), todayAt(10, 30)]
    page({ body: { data: [] } }, { 'POST /api/v1/me/study-sessions': refusal(from, to) })
    renderApp('/dashboard/schedule')
    await user.click(await screen.findByRole('button', { name: add }, wait))
    await user.type(screen.getByRole('textbox', { name }), 'Custom session')
    await user.click(screen.getByRole('button', { name: save }))

    const alert = await within(screen.getByRole('dialog')).findByRole('alert')
    const range = `(${clock(locale, from)}-${clock(locale, to)})`
    expect(alert.textContent).toBe(
      locale === 'en' ? `This overlaps 'Writing class' ${range}. Choose another time.` : `Trùng giờ với 'Writing class' ${range}. Hãy chọn khung giờ khác.`,
    )
    expect(screen.getByRole('textbox', { name })).toHaveValue('Custom session')
    for (const label of [startLabel, endLabel]) {
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByLabelText(label)).toHaveAccessibleDescription(alert.textContent!)
    }

    fireEvent.change(screen.getByLabelText(startLabel), { target: { value: '11:00' } })
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText(startLabel)).not.toHaveAttribute('aria-invalid')
  })

  it('adds the date when the overlapped item is on another day than the one chosen (edit)', async () => {
    const user = userEvent.setup()
    const [from, to] = [todayAt(9, 0, 1), todayAt(10, 0, 1)]
    const session = { id: 'ss_1', title: 'Custom session', starts_at: todayAt(9), ends_at: todayAt(10), notes: null }
    page(
      { body: { data: [] } },
      { 'GET /api/v1/me/study-sessions': { body: { data: [session] } }, 'PATCH /api/v1/me/study-sessions/ss_1': refusal(from, to) },
    )
    renderApp('/dashboard/schedule')
    await user.click(await screen.findByRole('button', { name: /^Custom session,/ }, wait))
    await user.click(screen.getByRole('button', { name: 'Save session' }))
    expect((await within(screen.getByRole('dialog')).findByRole('alert')).textContent).toBe(
      `This overlaps 'Writing class' (${clock('en', from, true)}-${clock('en', to)}). Choose another time.`,
    )
    expect(screen.getByRole('textbox', { name: 'Session name' })).toBeInTheDocument()
  })

  it('shows an error with retry when the sessions cannot be loaded', async () => {
    page({ body: { data: [] } }, { 'GET /api/v1/me/study-sessions': { status: 500, body: { message: 'x', code: 'server_error' } } })
    renderApp('/dashboard/schedule')
    expect(await screen.findByRole('button', { name: /try again/i }, { timeout: 10_000 })).toBeInTheDocument()
  })

  it('removes the old browser-only sessions and any sample sessions on load, and shows none of them', async () => {
    localStorage.setItem(
      'my-schedule.v1',
      JSON.stringify({ version: 1, studySessions: [{ id: 'sample-study-1', kind: 'study', title: 'Sample writing', date: '2026-12-08', startTime: '09:00', endTime: '10:00', notes: '' }] }),
    )
    localStorage.setItem('sample-study-2', '{}')
    localStorage.setItem('unrelated', 'keep')
    page({ body: { data: [] } })
    renderApp('/dashboard/schedule')
    await screen.findByRole('heading', { level: 1, name: 'My Schedule' }, wait)
    await waitFor(() => expect(localStorage.getItem('my-schedule.v1')).toBeNull())
    expect(localStorage.getItem('sample-study-2')).toBeNull()
    expect(localStorage.getItem('unrelated')).toBe('keep')
    expect(screen.queryByText('Sample writing')).toBeNull()
  })
})

describe('My schedule rail', () => {
  it('shows the zero-data state of every card', async () => {
    page({ body: { data: [] } })
    renderApp('/dashboard/schedule')
    const upNext = await within(document.body).findByRole('region', { name: 'Up next' }, wait)
    expect(rail().contains(upNext)).toBe(true)
    expect(within(upNext).getByText('Next 3 items')).toBeInTheDocument()
    const upNextEmpty = (await within(upNext).findByText('Nothing coming up yet.')).closest('.schedule-rail-empty')!
    expect(upNextEmpty.querySelector('svg')).not.toBeNull()
    expect(within(upNextEmpty as HTMLElement).queryByRole('button')).toBeNull()
    const courses = within(rail()).getByRole('region', { name: 'Courses this week' })
    const coursesEmpty = within(courses).getByText('No courses for you this week.').closest('.schedule-rail-empty') as HTMLElement
    expect(coursesEmpty.querySelector('svg')).not.toBeNull()
    expect(within(coursesEmpty).getByRole('button', { name: 'Explore courses' })).toHaveClass('schedule-rail-pill')
    const important = within(rail()).getByRole('region', { name: 'Important days' })
    expect(within(important).getByText('No events coming up.').closest('.schedule-rail-empty')?.querySelector('svg')).not.toBeNull()
    expect(rail().querySelector('.schedule-rail-tile')).toBeNull()
    // The old notifications card is gone (the bell replaces it).
    expect(within(rail()).queryByRole('region', { name: 'Notifications' })).toBeNull()
  })

  it('lists the next three items, this week\'s courses and upcoming events', async () => {
    // Midday, so the +2h and +4h items never run past midnight (which drops the end time).
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 9, 10) })
    const items = [
      item({ id: 'exam:1', kind: 'exam', title: 'Reading Test', starts_at: inHours(2), ends_at: inHours(3) }),
      item({ id: 'session:1', kind: 'course', title: 'Speaking class', starts_at: inHours(4), ends_at: inHours(5) }),
      item({ id: 'event:1', kind: 'event', title: 'Mock day', starts_at: inHours(26), ends_at: null, description: 'Bring headphones' }),
      item({ id: 'event:2', kind: 'event', title: 'Later event', starts_at: inHours(72), ends_at: null }),
      item({ id: 'event:0', kind: 'event', title: 'Past event', starts_at: inHours(-30), ends_at: inHours(-29) }),
    ]
    page({ body: { data: items } })
    renderApp('/dashboard/schedule')
    const upNext = await within(document.body).findByRole('region', { name: 'Up next' }, wait)
    await within(upNext).findByText('Reading Test')
    const titles = within(upNext).getAllByRole('listitem').map((li) => li.querySelector('strong')!.textContent)
    expect(titles).toEqual(['Reading Test', 'Speaking class', 'Mock day'])
    expect(within(upNext).getByText('Test')).toHaveClass('schedule-rail-chip--exam')
    const examTile = within(upNext).getByText('Reading Test').closest('.schedule-rail-tile')!
    expect(examTile.querySelector('.schedule-rail-tile__mark')).toHaveClass('schedule-rail-mark--exam')
    // Within the coming week: the weekday and the time range.
    const weekday = new Intl.DateTimeFormat('en', { weekday: 'long' }).format(new Date(items[0].starts_at))
    expect(examTile.querySelector('.schedule-rail-tile__copy > span')?.textContent).toMatch(new RegExp(`^${weekday} · .+ – .+$`))
    const courses = within(rail()).getByRole('region', { name: 'Courses this week' })
    expect(within(courses).getByText('Speaking class').closest('.schedule-rail-tile')!.querySelector('.schedule-rail-chip--course')).toHaveTextContent('Course')
    expect(within(courses).getByRole('button', { name: 'Explore courses' })).toBeInTheDocument()
    expect(courses.querySelector('.schedule-rail-empty')).toBeNull()
    const important = within(rail()).getByRole('region', { name: 'Important days' })
    expect(within(important).getAllByRole('listitem').map((li) => li.querySelector('.schedule-rail-tile__copy strong')!.textContent)).toEqual(['Mock day', 'Later event'])
    expect(within(important).getAllByText('Event')[0]).toHaveClass('schedule-rail-chip--event')
    expect(within(important).getByText(/Bring headphones/)).toBeInTheDocument()
  })

  it('browses courses: Join and Leave call the API, then the courses and the schedule are read again', async () => {
    const user = userEvent.setup()
    let courses: Course[] = [
      { id: 'C1', title: 'Writing Accelerator', description: 'Live classes on Task 2.', enrolled: false, sessions_count: 4, next_session_at: inHours(30) },
      { id: 'C2', title: 'Speaking Club', description: null, enrolled: true, sessions_count: 2, next_session_at: null },
    ]
    const server = page(
      { body: { data: [] } },
      {
        'GET /api/v1/courses': () => ({ body: { data: courses } }),
        'POST /api/v1/courses/C1/enroll': () => {
          courses = courses.map((c) => (c.id === 'C1' ? { ...c, enrolled: true } : c))
          return { status: 204 }
        },
        'DELETE /api/v1/courses/C2/enroll': () => {
          courses = courses.map((c) => (c.id === 'C2' ? { ...c, enrolled: false } : c))
          return { status: 204 }
        },
      },
    )
    renderApp('/dashboard/schedule')
    const card = await within(document.body).findByRole('region', { name: 'Courses this week' }, wait)
    await user.click(within(card).getByRole('button', { name: 'Explore courses' }))
    const dialog = await screen.findByRole('dialog', { name: 'Browse courses' })
    expect(await within(dialog).findByText('Writing Accelerator')).toBeInTheDocument()
    expect(within(dialog).getByText(/4 sessions · next/)).toBeInTheDocument()
    const scheduleReads = server.count('GET', '/api/v1/me/schedule')

    await user.click(within(dialog).getByRole('button', { name: 'Join Writing Accelerator' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/courses/C1/enroll')).toBe(1))
    expect(await within(dialog).findByRole('button', { name: 'Leave Writing Accelerator' })).toBeInTheDocument()
    await waitFor(() => expect(server.count('GET', '/api/v1/me/schedule')).toBeGreaterThan(scheduleReads))
    expect(await screen.findByText('You joined Writing Accelerator.')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Leave Speaking Club' }))
    await waitFor(() => expect(server.count('DELETE', '/api/v1/courses/C2/enroll')).toBe(1))
    expect(await within(dialog).findByRole('button', { name: 'Join Speaking Club' })).toBeInTheDocument()
  })

  it('says so when no course is open', async () => {
    const user = userEvent.setup()
    page({ body: { data: [] } }, { 'GET /api/v1/courses': { body: { data: [] } } })
    renderApp('/dashboard/schedule')
    const card = await within(document.body).findByRole('region', { name: 'Courses this week' }, wait)
    await user.click(within(card).getByRole('button', { name: 'Explore courses' }))
    expect(await within(await screen.findByRole('dialog', { name: 'Browse courses' })).findByText('No courses are open yet.')).toBeInTheDocument()
  })
})

describe('overlapping items', () => {
  const mine = (over: Partial<StudySessionItem> = {}): StudySessionItem => ({
    id: 'ss_1', title: 'My writing', starts_at: todayAt(10), ends_at: todayAt(11), notes: null, ...over,
  })
  const course = item({ id: 'session:3', kind: 'course', title: 'Writing class', starts_at: todayAt(10, 30), ends_at: todayAt(11, 30) })
  const open = (items: ScheduleItem[], sessions: StudySessionItem[]) => {
    page({ body: { data: items } }, { 'GET /api/v1/me/study-sessions': { body: { data: sessions } } })
    renderApp('/dashboard/schedule')
  }
  const weekday = () => new Intl.DateTimeFormat('en', { weekday: 'long' }).format(new Date())
  // A fixed clock (only Date: timers stay real for user-event): 08:00 today, before every clash below.
  const setClock = (hour: number) => vi.setSystemTime(new Date(todayAt(hour)))
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    setClock(8)
  })
  afterEach(() => vi.useRealTimers())
  const bannerOne = '1 of your sessions this week overlaps an item added by an administrator.'

  it('warns on the own session and in a banner whose View lists the slot, then changes the time', async () => {
    const user = userEvent.setup()
    open([course], [mine()])
    const block = await screen.findByRole('button', { name: /^My writing, .*Overlaps an item added by an administrator$/ }, wait)
    await waitFor(() => expect(block).toHaveClass('schedule-event--left'))
    expect(block.querySelector('.schedule-event__warning')).not.toBeNull()
    expect(screen.getByRole('button', { name: /^Writing class,/ })).toHaveClass('schedule-event--right')
    expect(screen.getByText(bannerOne)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'View' }))
    const dialog = await screen.findByRole('dialog', { name: `${weekday()} · 10 AM–11:30 AM` })
    expect(within(dialog).getByText('2 items in this time slot')).toBeInTheDocument()
    expect(within(dialog).getByText('Overlaps an item added by an administrator')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Change time' }))
    expect(await screen.findByRole('dialog', { name: 'Edit study session' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Session name' })).toHaveValue('My writing')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })

  it('opens the slot from the warned block, keeps the warning under a filter, and opens an admin item read-only', async () => {
    const user = userEvent.setup()
    open([course], [mine()])
    await screen.findByRole('button', { name: /^Writing class,/ }, wait)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter calendar' }), 'study')
    const block = await screen.findByRole('button', { name: /^My writing, .*Overlaps/ })
    expect(block).not.toHaveClass('schedule-event--left')
    await user.click(block)
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /Writing class/ }))
    const detail = await screen.findByRole('dialog', { name: 'Writing class' })
    expect(within(detail).queryByRole('textbox')).toBeNull()
  })

  it('collapses three concurrent items behind "+N", led by the warned session', async () => {
    const user = userEvent.setup()
    open([course, item({ id: 'event:5', title: 'Club', starts_at: todayAt(9, 45), ends_at: todayAt(10, 45) })], [mine()])
    const more = await screen.findByRole('button', { name: /^\+2 more,/ }, wait)
    expect(await screen.findByRole('button', { name: /^My writing,/ })).toHaveClass('schedule-event--left')
    expect(screen.queryByRole('button', { name: /^Club,/ })).toBeNull()
    await user.click(more)
    const dialog = await screen.findByRole('dialog', { name: `${weekday()} · 9:45 AM–11:30 AM` })
    expect(within(dialog).getByText('3 items in this time slot')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /Club/ }))
    expect(await screen.findByRole('dialog', { name: 'Club' })).toBeInTheDocument()
  })

  it('shows no banner or warning without a clash, and a block opens the editor as before', async () => {
    const user = userEvent.setup()
    open([item({ id: 'event:2', title: 'Open day', starts_at: todayAt(10), ends_at: null, all_day: true })], [mine()])
    await user.click(await screen.findByRole('button', { name: /^My writing,/ }, wait))
    expect(await screen.findByRole('dialog', { name: 'Edit study session' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'View' })).toBeNull()
    expect(document.querySelector('.schedule-event__warning')).toBeNull()
  })

  it('drops a clash from the banner once it is over, but keeps the block warned', async () => {
    setClock(12) // the clash ran 10:30-11:00
    open([course], [mine()])
    const block = await screen.findByRole('button', { name: /^My writing, .*Overlaps an item added by an administrator$/ }, wait)
    expect(block.querySelector('.schedule-event__warning')).not.toBeNull()
    expect(screen.queryByText(bannerOne)).toBeNull()
    expect(screen.queryByRole('button', { name: 'View' })).toBeNull()
  })

  it('dismisses the banner for good, and shows it again for a new clash', async () => {
    const user = userEvent.setup()
    open([course], [mine()])
    const banner = (await screen.findByText(bannerOne, {}, wait)).closest('.alert') as HTMLElement
    await user.click(within(banner).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(bannerOne)).toBeNull()
    expect(JSON.parse(localStorage.getItem('schedule.dismissedClashes')!)).toEqual([`ss_1@${new Date(todayAt(11)).getTime()}`])

    // Still dismissed on the next visit.
    cleanup()
    open([course], [mine()])
    await screen.findByRole('button', { name: /^My writing, .*Overlaps/ }, wait)
    expect(screen.queryByText(bannerOne)).toBeNull()

    // The session moved into another clash (a new end): the banner is back.
    cleanup()
    open([course], [mine({ starts_at: todayAt(11), ends_at: todayAt(12) })])
    expect(await screen.findByText(bannerOne, {}, wait)).toBeInTheDocument()
  })

  it('drops dismissed clashes that are over from the store on load', async () => {
    const past = `ss_old@${new Date(todayAt(7)).getTime()}`
    const future = `ss_1@${new Date(todayAt(11)).getTime()}`
    localStorage.setItem('schedule.dismissedClashes', JSON.stringify([past, future]))
    open([course], [mine()])
    await screen.findByRole('button', { name: /^My writing, .*Overlaps/ }, wait)
    expect(screen.queryByText(bannerOne)).toBeNull()
    expect(JSON.parse(localStorage.getItem('schedule.dismissedClashes')!)).toEqual([future])
  })

  it('words the banner and the slot dialog in Vietnamese, counting every warned session', async () => {
    localStorage.setItem('locale', 'vi')
    const user = userEvent.setup()
    open([course], [mine(), mine({ id: 'ss_2', title: 'My reading', starts_at: todayAt(11), ends_at: todayAt(12) })])
    expect(await screen.findByText('Tuần này có 2 lịch của bạn trùng giờ với lịch do quản trị viên thêm.', {}, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Xem' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('2 lịch trong khung giờ này')).toBeInTheDocument()
    expect(within(dialog).getByText('Trùng với lịch quản trị viên thêm')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Dời giờ' })).toBeInTheDocument()
  })
})
