import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProgressSummary, StudentExam } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { makeExam } from '../exam-player/examFixtures'
import { makePlan, planReply } from '../../test/planHelpers'

const wait = { timeout: 5000 }
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }

const EXAMS: StudentExam[] = [
  makeExam({ id: 'E1', slug: 'mock-1', title: 'Full Mock 1', kind: 'FULL_MOCK', skill: null, question_count: 80, is_new: true, thumbnail_url: 'https://cdn.test/mock-1.png' }),
  makeExam({ id: 'E2', slug: 'listening-practice', title: 'Listening Practice', kind: 'SKILL_TEST', skill: 'LISTENING', question_count: 40, time_limit_seconds: 1830 }),
  makeExam({ id: 'E3', slug: 'reading-part-1', title: 'Reading Part 1', kind: 'PART_TEST', skill: 'READING', question_count: 13, access: { allowed: false, reason: 'quota_exceeded' } }),
  makeExam({
    id: 'E4',
    slug: 'listening-part-2',
    title: 'Listening Part 2',
    kind: 'PART_TEST',
    skill: 'LISTENING',
    active_attempt_id: 'ATT9',
    access: { allowed: false, reason: 'quota_exceeded' },
    unfinished: { attempt_id: 'ATT9', answered: 12, total: 40 },
  }),
]

function summary(over: Partial<ProgressSummary> = {}): ProgressSummary {
  const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']
  return {
    range: 'week',
    from: '2026-11-30',
    to: '2026-12-06',
    timezone: 'Asia/Ho_Chi_Minh',
    tests_taken: { count: 0, previous: null },
    latest_band: null,
    skills: [],
    study: { total_seconds: 0, streak: { current: 0, longest: 0, freezes_available: 0 }, by_day: days.map((date) => ({ date, seconds: 0, attempts: 0 })) },
    history: [],
    ...over,
  }
}

/** The catalog filtered the way the server does: by kind, title search and sort. */
const catalog: ServerReply = (url) => {
  const kind = url.searchParams.get('kind') ?? ''
  const q = (url.searchParams.get('q') ?? '').toLowerCase()
  let rows = EXAMS.filter((e) => (kind === '' || e.kind === kind) && e.title.toLowerCase().includes(q))
  if (url.searchParams.get('sort') === 'title') rows = [...rows].sort((a, b) => a.title.localeCompare(b.title))
  return { body: listOf(rows) }
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
})
afterEach(() => {
  resetViewport()
  vi.unstubAllGlobals()
})

const grid = () => screen.findByRole('region', { name: 'Tests' }, wait)

describe('Library page (exam catalog API)', () => {
  it('lists the tests in the original card design: one skill tag, New badge, cover, question count and duration, no mode badge', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': catalog })
    renderApp('/dashboard/library')
    expect(await screen.findByRole('heading', { level: 1, name: 'Your test library' }, wait)).toHaveClass('visually-hidden')
    const list = await grid()
    expect(within(list).getAllByRole('article')).toHaveLength(4)
    expect(screen.getByText('4 tests')).toBeInTheDocument()

    const mock = within(list).getByRole('article', { name: 'Full Mock 1' })
    expect(within(mock).getByText('New')).toBeInTheDocument()
    expect(within(mock).getByText('Full test')).toBeInTheDocument()
    expect(within(mock).getByText('80 questions')).toBeInTheDocument()
    expect(mock.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/mock-1.png')
    // Untimed (null): no duration.
    expect(within(mock).queryByText(/min$/)).toBeNull()

    const practice = within(list).getByRole('article', { name: 'Listening Practice' })
    expect(within(practice).getByText('Listening')).toBeInTheDocument()
    // 1830 s rounds up to 31 minutes.
    expect(within(practice).getByText('31 min')).toBeInTheDocument()
    expect(practice.querySelector('img:not(.site-logo)')).toBeNull()
    expect(practice.querySelector('.lib-card__cover img.site-logo')).not.toBeNull()
    expect(within(practice).queryByText('New')).toBeNull()

    // No mode badge on any card ("Full test" is also the full-mock skill tag, so only the other modes are checked).
    for (const mode of ['Skill test', 'Part test']) expect(within(list).queryByText(mode)).toBeNull()
    expect(screen.queryByText('Sample data')).toBeNull()
  })

  it('makes the whole card one control: a single button named by the title, with no link or other control nested inside', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': catalog })
    renderApp('/dashboard/library')
    const list = await grid()
    for (const card of within(list).getAllByRole('article')) {
      const buttons = within(card).getAllByRole('button')
      expect(buttons).toHaveLength(1)
      expect(within(card).queryAllByRole('link')).toHaveLength(0)
      expect(buttons[0]).toHaveAccessibleName(card.querySelector('h2')!.textContent!)
      expect(buttons[0].querySelector('a, button, input')).toBeNull()
    }
    // The quota lock is plain text now.
    const locked = within(list).getByRole('article', { name: 'Reading Part 1' })
    expect(within(locked).getByText('Monthly limit reached')).toBeInTheDocument()
  })

  it('shows the progress bar only for a counted unfinished attempt, and no amber "In progress" badge', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': catalog })
    renderApp('/dashboard/library')
    const list = await grid()
    const running = within(list).getByRole('article', { name: 'Listening Part 2' })
    expect(within(running).getByText('In progress')).toBeInTheDocument()
    expect(within(running).getByText('30% complete')).toBeInTheDocument()
    expect(within(running).getByRole('progressbar', { name: 'Learning progress: 30%' })).toHaveAttribute('aria-valuenow', '30')
    expect(within(running).queryByText('Monthly limit reached')).toBeNull()
    expect(within(list).getAllByRole('progressbar')).toHaveLength(1)
    expect(document.querySelector('.lib-card .badge--warning')).toBeNull()
  })

  it('opens the summary page on a card click for a new or completed test, without starting anything', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...me, 'GET /api/v1/exams': catalog })
    const { router } = renderApp('/dashboard/library')
    const list = await grid()
    await user.click(within(list).getByRole('button', { name: 'Listening Practice' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/exams/listening-practice'), wait)
    expect(router.state.location.search).toBe('')
    expect(server.calls.some((c) => c.method === 'POST' && c.path.startsWith('/api/v1/exams/'))).toBe(false)
  })

  it('asks to continue or start over for a counted unfinished attempt: Cancel closes, Start over opens the summary page with restart', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...me, 'GET /api/v1/exams': catalog })
    const { router } = renderApp('/dashboard/library')
    const list = await grid()
    const control = within(list).getByRole('button', { name: 'Listening Part 2' })

    await user.click(control)
    let dialog = await screen.findByRole('dialog', { name: 'Continue or start over?' }, wait)
    expect(within(dialog).getByText('You have answered 30% of "Listening Part 2".')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Continue or start over?' })).toBeNull())
    expect(router.state.location.pathname).toBe('/dashboard/library')

    await user.click(control)
    dialog = await screen.findByRole('dialog', { name: 'Continue or start over?' }, wait)
    await user.click(within(dialog).getByRole('button', { name: 'Start over' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/exams/listening-part-2'), wait)
    expect(router.state.location.search).toBe('?restart=1')
    // Nothing is started from the Library: the summary page's Start does it.
    expect(server.calls.some((c) => c.method === 'POST' && c.path.startsWith('/api/v1/exams/'))).toBe(false)
  })

  it('continues the unfinished attempt without starting anything', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...me, 'GET /api/v1/exams': catalog })
    const { router } = renderApp('/dashboard/library')
    const list = await grid()
    await user.click(within(list).getByRole('button', { name: 'Listening Part 2' }))
    const dialog = await screen.findByRole('dialog', { name: 'Continue or start over?' }, wait)
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/exam/attempts/ATT9'), wait)
    expect(server.calls.some((c) => c.method === 'POST' && c.path.startsWith('/api/v1/exams/'))).toBe(false)
  })

  it('shows the monthly-limit notice in a dialog for a locked card, without navigating or asking the server', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...me, 'GET /api/v1/exams': catalog, 'GET /api/v1/me/plan': planReply(makePlan('FREE', { PART_TEST: { used: 5 } })) })
    const { router } = renderApp('/dashboard/library')
    const list = await grid()
    await user.click(within(list).getByRole('button', { name: 'Reading Part 1' }))
    const dialog = await screen.findByRole('dialog', { name: 'Monthly limit reached' }, wait)
    expect(within(dialog).getByRole('link', { name: 'Upgrade plan' })).toHaveAttribute('href', '/packages')
    expect(await within(dialog).findByText(/monthly limit for part tests on your Basic plan \(5 per month\)/, undefined, wait)).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)
    expect(router.state.location.pathname).toBe('/dashboard/library')
  })

  it('notes the latest completion on the card: date and time, score and estimated band; per-skill bands for a full mock; date only without a score', async () => {
    const done = { attempt_id: 'D1', submitted_at: '2026-12-05T03:30:00Z' }
    mockServer({
      ...me,
      'GET /api/v1/exams': {
        body: listOf([
          makeExam({ id: 'L1', slug: 'l1', title: 'Scored Test', last_result: { ...done, score: { raw_score: 8, raw_max: 10, percentage: 80, band: 6.5, bands: [] } } }),
          makeExam({
            id: 'F1',
            slug: 'f1',
            title: 'Mock Test',
            kind: 'FULL_MOCK',
            skill: null,
            last_result: {
              ...done,
              score: {
                raw_score: 55,
                raw_max: 80,
                percentage: 68.75,
                band: null,
                bands: [
                  { skill: 'LISTENING', raw_score: 30, raw_max: 40, band: 7.0 },
                  { skill: 'READING', raw_score: 25, raw_max: 40, band: 6.0 },
                ],
              },
            },
          }),
          makeExam({ id: 'N1', slug: 'n1', title: 'Unscored Test', last_result: { ...done, score: null } }),
          makeExam({ id: 'X1', slug: 'x1', title: 'Never Done', last_result: null }),
          makeExam({ id: 'U1', slug: 'u1', title: 'Running Test', last_result: { ...done, score: { raw_score: 5, raw_max: 10, percentage: 50, band: null } }, unfinished: { attempt_id: 'R1', answered: 4, total: 10 } }),
        ]),
      },
    })
    renderApp('/dashboard/library')
    const list = await grid()
    const note = (title: string) => within(list).getByRole('article', { name: title }).querySelector('.last-result')
    expect(note('Scored Test')?.textContent).toMatch(/^Last completed .+2026.+ · 8\/10 \(80%\) · Band 6\.5 est\.$/)
    expect(note('Mock Test')?.textContent).toMatch(/ · 55\/80 \(69%\) · Listening 7\.0 · Reading 6\.0 est\.$/)
    expect(note('Unscored Test')?.textContent).toMatch(/^Last completed [^·]+$/)
    expect(note('Never Done')).toBeNull()
    // No band: no "est." either; the note sits above the progress bar.
    const running = within(list).getByRole('article', { name: 'Running Test' })
    expect(note('Running Test')?.textContent).toMatch(/ · 5\/10 \(50%\)$/)
    expect(note('Running Test')!.compareDocumentPosition(running.querySelector('.lib-card__progress')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Still a single control per card.
    for (const card of within(list).getAllByRole('article')) expect(within(card).getAllByRole('button')).toHaveLength(1)
    expect(screen.queryByText(/Practice estimate/)).toBeNull()
  })

  it('writes the latest completion in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer({
      ...me,
      'GET /api/v1/exams': { body: listOf([makeExam({ last_result: { attempt_id: 'D1', submitted_at: '2026-12-05T03:30:00Z', score: { raw_score: 8, raw_max: 10, percentage: 80, band: 6.5 } } })]) },
    })
    renderApp('/dashboard/library')
    const list = await screen.findByRole('region', { name: 'Đề thi' }, wait)
    expect(list.querySelector('.last-result')?.textContent).toMatch(/^Hoàn thành gần nhất .+ · 8\/10 \(80%\) · Band 6\.5 ước tính$/)
    window.localStorage.clear()
  })

  it('notes an upcoming or closed scheduled exam on the card, and its click opens the summary page', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...me,
      'GET /api/v1/exams': {
        body: listOf([
          makeExam({ id: 'S1', slug: 'soon', title: 'Soon Test', schedule: { starts_at: '2026-12-20T02:00:00Z', ends_at: null, state: 'UPCOMING' }, access: { allowed: false, reason: 'exam_not_open' } }),
          makeExam({ id: 'S2', slug: 'gone', title: 'Gone Test', schedule: { starts_at: null, ends_at: '2026-12-01T10:00:00Z', state: 'CLOSED' }, access: { allowed: false, reason: 'exam_closed' } }),
          makeExam({ id: 'S3', slug: 'open', title: 'Open Test', schedule: { starts_at: '2026-12-01T00:00:00Z', ends_at: null, state: 'OPEN' } }),
        ]),
      },
    })
    const { router } = renderApp('/dashboard/library')
    const list = await grid()
    const soon = within(list).getByRole('article', { name: 'Soon Test' })
    expect(within(soon).getByText(/^Opens .+2026/)).toBeInTheDocument()
    // A gated exam is not shown as "monthly limit reached".
    expect(within(soon).queryByText('Monthly limit reached')).toBeNull()
    expect(within(within(list).getByRole('article', { name: 'Gone Test' })).getByText('Closed')).toBeInTheDocument()
    expect(within(list).getByRole('article', { name: 'Open Test' }).querySelector('.lib-card__schedule')).toBeNull()
    // Still a single control per card.
    expect(within(soon).getAllByRole('button')).toHaveLength(1)
    await user.click(within(soon).getByRole('button', { name: 'Soon Test' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/exams/soon'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('filters by type through the API, searches by title and sorts by name or newest', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...me, 'GET /api/v1/exams': catalog })
    renderApp('/dashboard/library')
    await grid()
    expect(server.calls.some((c) => c.path.startsWith('/api/v1/exams') && c.path.includes('sort=newest'))).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Part tests' }))
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Tests' })).getAllByRole('article')).toHaveLength(2))
    expect(screen.getByRole('button', { name: 'Part tests' })).toHaveAttribute('aria-pressed', 'true')
    expect(server.calls.some((c) => c.path.includes('kind=PART_TEST'))).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Full tests' }))
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('kind=FULL_MOCK'))).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Skill tests' }))
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('kind=SKILL_TEST'))).toBe(true))
    await user.click(screen.getByRole('button', { name: 'All tests' }))

    await user.type(screen.getByRole('searchbox', { name: 'Search tests' }), 'reading')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('q=reading'))).toBe(true), wait)
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Tests' })).getAllByRole('article')).toHaveLength(1))

    await user.clear(screen.getByRole('searchbox', { name: 'Search tests' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'name')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('sort=title'))).toBe(true))
  })

  it('offers to clear filters when nothing matches, and says when nothing is published', async () => {
    const user = userEvent.setup()
    mockServer({ ...me, 'GET /api/v1/exams': catalog })
    renderApp('/dashboard/library')
    await grid()
    await user.type(screen.getByRole('searchbox', { name: 'Search tests' }), 'zzz')
    expect(await screen.findByRole('heading', { name: 'No tests found' }, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear search and filters' }))
    expect(await grid()).toBeInTheDocument()
  })

  it('shows an empty state when no test is published', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': { body: listOf([]) } })
    renderApp('/dashboard/library')
    expect(await screen.findByRole('heading', { name: 'No tests published yet' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear search and filters' })).toBeNull()
  })

  it('shows a retry when the catalog fails', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': { status: 500, body: { message: 'x', code: 'server_error' } } })
    renderApp('/dashboard/library')
    expect(await screen.findByRole('button', { name: /try again/i }, { timeout: 10_000 })).toBeInTheDocument()
  })
})

describe('Library rail', () => {
  const rail = () => document.querySelector<HTMLElement>('.dash__rail')!

  it('shows Continue from the in-progress attempt, New from the newest tests and this week\'s activity from the progress summary', async () => {
    const days = summary().study.by_day.map((d, i) => (i === 6 ? { ...d, seconds: 1800, attempts: 2 } : i === 4 ? { ...d, seconds: 600, attempts: 1 } : d))
    const server = mockServer({
      ...me,
      'GET /api/v1/exams': catalog,
      'GET /api/v1/attempts': {
        body: listOf([
          {
            id: 'ATT9',
            mode: 'PART_TEST',
            status: 'IN_PROGRESS',
            result_status: 'PENDING',
            exam: { id: 'E4', slug: 'listening-part-2', title: 'Listening Part 2', kind: 'PART_TEST', skill: 'LISTENING', module: 'ACADEMIC', version: 1 },
            started_at: '2026-12-05T10:00:00+07:00',
            deadline_at: null,
            submitted_at: null,
            expired_at: null,
            score: null,
            progress: { answered: 3, total: 10 },
          },
        ]),
      },
      'GET /api/v1/progress/summary': { body: { data: summary({ study: { total_seconds: 2400, streak: { current: 1, longest: 3, freezes_available: 0 }, by_day: days } }) } },
    })
    renderApp('/dashboard/library')
    await grid()
    const continueCard = await within(rail()).findByRole('region', { name: 'Continue where you left off' }, wait)
    expect(within(continueCard).getByText('Listening Part 2')).toBeInTheDocument()
    expect(within(continueCard).getByRole('link', { name: 'Continue test' })).toHaveAttribute('href', '/exam/attempts/ATT9')
    // Only attempts that already count for the quota are offered.
    expect(server.calls.some((c) => c.path === '/api/v1/attempts?status=IN_PROGRESS&counted=1&per_page=1')).toBe(true)
    expect(within(continueCard).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '30')

    const fresh = await within(rail()).findByRole('region', { name: 'New in Library' }, wait)
    expect(within(fresh).getAllByRole('listitem')).toHaveLength(1)
    expect(within(fresh).getByRole('link', { name: 'Full Mock 1' })).toHaveAttribute('href', '/dashboard/exams/mock-1')

    const activity = await within(rail()).findByRole('region', { name: 'Learning activity' }, wait)
    expect(within(activity).getAllByRole('progressbar')).toHaveLength(3)
    for (const period of ['Today', 'This week', 'This month']) expect(within(activity).getByText(period)).toBeInTheDocument()
    expect(within(activity).getAllByText(/ tests$/)).toHaveLength(3)
  })

  it('hides the Continue card without a counted unfinished attempt, and keeps the activity card without data', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/exams': { body: listOf([makeExam({ is_new: false })]) },
      'GET /api/v1/attempts': { body: listOf([]) },
      'GET /api/v1/progress/summary': { body: { data: summary() } },
    })
    renderApp('/dashboard/library')
    await grid()
    await waitFor(() => expect(server.count('GET', '/api/v1/attempts')).toBeGreaterThan(0))
    expect(await within(rail()).findByRole('region', { name: 'Learning activity' }, wait)).toBeInTheDocument()
    expect(within(rail()).queryByRole('region', { name: 'Continue where you left off' })).toBeNull()
    expect(within(rail()).queryByRole('region', { name: 'New in Library' })).toBeNull()
    expect(screen.queryByText('Sample data')).toBeNull()
    expect(within(rail()).queryByRole('region', { name: 'Special offer' })).toBeNull()
  })

  it('still shows the activity card (zero study time) when the rail sources fail, without the Continue card', async () => {
    mockServer({
      ...me,
      'GET /api/v1/exams': (url) => (url.searchParams.get('per_page') === '10' ? { status: 404, body: { message: 'x', code: 'not_found' } } : { body: listOf(EXAMS) }),
      'GET /api/v1/attempts': { status: 404, body: { message: 'x', code: 'not_found' } },
      'GET /api/v1/progress/summary': { status: 404, body: { message: 'x', code: 'not_found' } },
    })
    renderApp('/dashboard/library')
    await grid()
    expect(await within(rail()).findByRole('region', { name: 'Learning activity' }, wait)).toBeInTheDocument()
    expect(within(rail()).queryByRole('region', { name: 'Continue where you left off' })).toBeNull()
  })

  it('shows the new-tests card next to the activity card', async () => {
    mockServer({
      ...me,
      'GET /api/v1/exams': catalog,
      'GET /api/v1/attempts': { body: listOf([]) },
      'GET /api/v1/progress/summary': { body: { data: summary() } },
    })
    renderApp('/dashboard/library')
    await grid()
    expect(await within(rail()).findByRole('region', { name: 'New in Library' }, wait)).toBeInTheDocument()
    expect(within(rail()).getByRole('region', { name: 'Learning activity' })).toBeInTheDocument()
  })
})
