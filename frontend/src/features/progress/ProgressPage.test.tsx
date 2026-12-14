import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProgressSummary } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { mondayOf, todayIn, weekDays } from './progressWeek'

const wait = { timeout: 5000 }
const ESTIMATE = 'Practice estimate, not an official IELTS score'
const DAYS = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']

function summary(over: Partial<ProgressSummary> = {}): ProgressSummary {
  return {
    range: 'month',
    from: '2026-11-06',
    to: '2026-12-06',
    timezone: 'Asia/Ho_Chi_Minh',
    tests_taken: { count: 5, previous: 3 },
    latest_band: { band: 6.5, skill: 'LISTENING', at: '2026-12-05T10:00:00+07:00', previous: 6.0 },
    skills: [
      {
        skill: 'LISTENING',
        attempts: 3,
        latest_band: 6.5,
        average_band: 6.0,
        average_accuracy: 0.724,
        trend: [
          { date: '2026-12-01', band: 6.0, accuracy: 0.65 },
          { date: '2026-12-05', band: 6.5, accuracy: 0.75 },
        ],
      },
      { skill: 'READING', attempts: 2, latest_band: 7.0, average_band: 7.0, average_accuracy: 0.8, trend: [{ date: '2026-12-03', band: 7.0, accuracy: 0.8 }] },
    ],
    study: {
      total_seconds: 5400,
      streak: { current: 2, longest: 5, freezes_available: 1 },
      by_day: DAYS.map((date, i) => ({ date, seconds: i >= 5 ? 1800 : i === 2 ? 1800 : 0, attempts: i >= 5 ? 1 : 0 })),
    },
    history: [
      {
        attempt_id: 'A1',
        status: 'SUBMITTED',
        mode: 'PART_TEST',
        started_at: '2026-12-05T09:30:00+07:00',
        submitted_at: '2026-12-05T10:00:00+07:00',
        raw_score: 8,
        raw_max: 10,
        band: 6.5,
        exam: { title: 'Listening Part 1', slug: 'listening-part-1', skill: 'LISTENING', kind: 'PART_TEST', thumbnail_url: null },
      },
      {
        attempt_id: 'A2',
        status: 'SUBMITTED',
        mode: 'FULL_MOCK',
        started_at: '2026-12-03T09:00:00+07:00',
        submitted_at: '2026-12-03T11:40:00+07:00',
        raw_score: 60,
        raw_max: 80,
        band: null,
        exam: { title: 'Full Mock 1', slug: 'full-mock-1', skill: null, kind: 'FULL_MOCK', thumbnail_url: 'https://cdn.test/full.png' },
      },
    ],
    ...over,
  }
}

const empty = (): ProgressSummary =>
  summary({
    tests_taken: { count: 0, previous: null },
    latest_band: null,
    skills: [],
    study: { total_seconds: 0, streak: { current: 0, longest: 0, freezes_available: 0 }, by_day: DAYS.map((date) => ({ date, seconds: 0, attempts: 0 })) },
    history: [],
  })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
})
afterEach(async () => {
  // Unmounted while fetch is still mocked: the dashboard sends a last study-time request on leave, one tick later
  // when a heartbeat is still in flight. Left to the real network it would sign the next test out.
  cleanup()
  await new Promise((resolve) => setTimeout(resolve, 50))
  window.localStorage.clear()
  resetViewport()
  vi.unstubAllGlobals()
})

describe('Progress page (progress summary API)', () => {
  it('shows the overview with deltas, the estimate label on bands, and asks the API again when the range changes', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/progress/summary': (url) => ({ body: { data: summary({ range: (url.searchParams.get('range') ?? 'month') as ProgressSummary['range'] }) } }),
    })
    renderApp('/dashboard/progress')
    expect(await screen.findByRole('heading', { level: 1, name: 'Progress' }, wait)).toHaveClass('visually-hidden')
    const overview = screen.getByRole('region', { name: 'Progress Overview' })
    expect(await within(overview).findByText('5', undefined, wait)).toBeInTheDocument()
    expect(within(overview).getByText('+2')).toBeInTheDocument()
    expect(within(overview).getByText('6.5')).toBeInTheDocument()
    expect(within(overview).getByText('+0.5')).toBeInTheDocument()
    expect(within(overview).getByText('vs previous test (6.0)')).toBeInTheDocument()
    expect(within(overview).getByText('1h 30m')).toBeInTheDocument()
    // The small estimate line under the band card is gone (the label stays on the other band cards).
    expect(within(overview).queryByText(ESTIMATE)).toBeNull()
    expect(server.calls.some((c) => c.path === '/api/v1/progress/summary?range=month')).toBe(true)

    await user.selectOptions(within(overview).getByRole('combobox', { name: 'Time range' }), 'quarter')
    await waitFor(() => expect(server.calls.some((c) => c.path === '/api/v1/progress/summary?range=quarter')).toBe(true))
    expect(screen.queryByText('Sample data')).toBeNull()
  })

  it('shows the original Performance card: overall estimate per day, skill toggles, target line switch and the estimate label', async () => {
    const user = userEvent.setup()
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser({ learning_goals: { target_band: 7.0, exam_date: null, study_purpose: null, current_level: null } }) } }, 'GET /api/v1/progress/summary': { body: { data: summary() } } })
    renderApp('/dashboard/progress')
    const card = await screen.findByRole('region', { name: 'Performance' }, wait)
    expect(within(card).getByText('Band score trends over time')).toBeInTheDocument()
    // Overall = mean of the skill bands of each day, to the nearest 0.5: 6.0 (Dec 1), 7.0 (Dec 3), 6.5 (Dec 5).
    expect(within(card).getByText('Overall Band changed from band 6.0 to band 6.5.')).toBeInTheDocument()
    const topics = within(card).getByRole('radiogroup', { name: 'Choose performance topics' })
    const overall = within(topics).getByRole('radio', { name: /Overall Band/ }).closest('label') as HTMLElement
    expect(within(overall).getByText('6.5')).toBeInTheDocument()
    expect(within(overall).getByText('+0.5')).toBeInTheDocument()
    const writing = within(topics).getByRole('radio', { name: /Writing/ }).closest('label') as HTMLElement
    expect(within(writing).getByText('–')).toBeInTheDocument()
    expect(within(writing).getByText('No comparison')).toBeInTheDocument()

    await user.click(within(topics).getByRole('radio', { name: /Reading/ }))
    expect(within(card).getByText('Reading changed from band 7.0 to band 7.0.')).toBeInTheDocument()
    await user.click(within(topics).getByRole('radio', { name: /Writing/ }))
    expect(within(card).getByText('No band estimates in this period yet.')).toBeInTheDocument()

    expect(within(card).getByRole('switch', { name: 'Target Band' })).not.toBeChecked()
    expect(within(card).getByText(/Practice estimate, not an official IELTS score The overall band is the average/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Band trend' })).toBeNull()
  })

  it('hides the target switch without a target band', async () => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/progress/summary': { body: { data: summary() } } })
    renderApp('/dashboard/progress')
    const card = await screen.findByRole('region', { name: 'Performance' }, wait)
    expect(within(card).queryByRole('switch')).toBeNull()
  })

  it('keeps the original skill card design for every skill, with zeros and no badge when a skill has no data', async () => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser({ learning_goals: { target_band: 7.0, exam_date: null, study_purpose: null, current_level: null } }) } }, 'GET /api/v1/progress/summary': { body: { data: summary() } } })
    renderApp('/dashboard/progress')
    const skills = await screen.findByRole('region', { name: 'Skills Overview' }, wait)
    const card = (name: string) => within(skills).getByRole('heading', { level: 3, name }).closest('.pr-skill-card') as HTMLElement
    const listening = card('Listening')
    // The average band of the range (6.0), not the latest (6.5); target progress uses it (6.0 / 7.0 = 86%).
    expect(within(listening).getByText('6.0')).toBeInTheDocument()
    expect(within(listening).queryByText('6.5')).toBeNull()
    expect(within(listening).getByText('+0.5')).toBeInTheDocument()
    expect(within(listening).getByText('7.0')).toBeInTheDocument()
    expect(within(listening).getByRole('progressbar', { name: 'Listening goal progress' })).toHaveAttribute('aria-valuenow', '86')

    const writing = card('Writing')
    expect(within(writing).getByText('–')).toBeInTheDocument()
    expect(within(writing).getByText('No change')).toBeInTheDocument()
    expect(within(writing).getByRole('progressbar', { name: 'Writing goal progress' })).toHaveAttribute('aria-valuenow', '0')
    expect(within(writing).getByText('0%')).toBeInTheDocument()
    expect(within(skills).queryByText('No data yet')).toBeNull()
    expect(within(skills).getByText(ESTIMATE)).toBeInTheDocument()
  })

  it('shows the original one-week Learning Activity card from the week summary, whatever the page range', async () => {
    const server = mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/progress/summary': { body: { data: summary() } } })
    renderApp('/dashboard/progress')
    const activity = await screen.findByRole('region', { name: 'Learning Activity' }, wait)
    expect(within(activity).getByText('Study time this week')).toBeInTheDocument()
    expect(await within(activity).findByText('You studied for 1h 30m this week, with a weekly goal of 8h.', undefined, wait)).toBeInTheDocument()
    expect(within(activity).getByText('Weekly study goal')).toBeInTheDocument()
    expect(within(activity).getByText('1h 30m / 8h')).toBeInTheDocument()
    expect(within(activity).getByRole('progressbar', { name: 'Weekly study goal' })).toHaveAttribute('aria-valuenow', '19')
    expect(within(activity).getByRole('button', { name: 'See all your activity' })).toBeInTheDocument()
    expect(server.calls.some((c) => c.path === '/api/v1/progress/summary?range=week')).toBe(true)
    expect(server.calls.some((c) => c.path === '/api/v1/progress/summary?range=month')).toBe(true)
  })

  it('always shows the Course Progress card with no courses, and the Courses tab with empty groups', async () => {
    const user = userEvent.setup()
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/progress/summary': { body: { data: summary() } } })
    renderApp('/dashboard/progress')
    const courses = await screen.findByRole('region', { name: 'Course Progress' }, wait)
    expect(within(courses).getByText('Pick up where you left off')).toBeInTheDocument()
    expect(within(courses).getByText('No courses in progress yet.')).toBeInTheDocument()
    expect(within(courses).queryByRole('article')).toBeNull()
    expect(screen.queryByText('IELTS Writing Task 2 Masterclass')).toBeNull()
    await user.click(within(courses).getByRole('button', { name: 'View all' }))
    const dialog = await screen.findByRole('dialog', { name: 'Progress details' }, wait)
    expect(within(dialog).getByRole('tab', { name: 'Courses' })).toHaveAttribute('aria-selected', 'true')
    expect(within(dialog).getByText('No courses in progress yet.')).toBeInTheDocument()
    expect(within(dialog).getByText('No completed courses yet.')).toBeInTheDocument()
  })

  it('shows the test history with links to results', async () => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/progress/summary': { body: { data: summary() } } })
    renderApp('/dashboard/progress')
    const history = await screen.findByRole('region', { name: 'Test history' }, wait)
    const rows = within(history).getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(within(rows[1]).getByRole('link', { name: 'Listening Part 1' })).toHaveAttribute('href', '/dashboard/attempts/A1/result')
    expect(within(rows[1]).getByText('8 / 10')).toBeInTheDocument()
    expect(within(rows[1]).getByText('6.5')).toBeInTheDocument()
    expect(within(rows[2]).getByText('–')).toBeInTheDocument()
    expect(rows[2].querySelector('img')).toHaveAttribute('src', 'https://cdn.test/full.png')
    expect(within(history).getByText(ESTIMATE)).toBeInTheDocument()
  })

  it('shows zero values and empty states when there is no data', async () => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/progress/summary': { body: { data: empty() } } })
    renderApp('/dashboard/progress')
    expect(await screen.findByText('No band yet', undefined, wait)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Performance' })).getByText('No band estimates in this period yet.')).toBeInTheDocument()
    const activity = screen.getByRole('region', { name: 'Learning Activity' })
    expect(await within(activity).findByText('0 min / 8h', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('No tests in this period yet.')).toBeInTheDocument()
    // Every skill keeps its card with zeros, and no "No data yet" label.
    expect(screen.queryByText('No data yet')).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Skills Overview' })).getAllByRole('progressbar')).toHaveLength(4)
  })

  it('shows a retry when the summary fails', async () => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/progress/summary': { status: 500, body: { message: 'x', code: 'server_error' } } })
    renderApp('/dashboard/progress')
    expect(await screen.findByRole('button', { name: /try again/i }, { timeout: 10_000 })).toBeInTheDocument()
  })

  it('shows the streak rail from the summary: current, longest and this week\'s days', async () => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/progress/summary': { body: { data: summary() } } })
    renderApp('/dashboard/progress')
    const streakTrigger = await screen.findByRole('button', { name: 'Study streak (2)' }, wait)
    await userEvent.setup().hover(streakTrigger)
    const streak = await screen.findByRole('region', { name: 'Study streak' }, wait)
    expect(within(streak).getByText('2-day streak')).toBeInTheDocument()
    expect(within(streak).getByText('Best: 5 days')).toBeInTheDocument()
    const days = streak.querySelector('.pr-streak__days')!
    expect(days).toHaveAttribute('aria-label', 'Current streak: 2 days')
    expect(days.children).toHaveLength(7)
    // One mark per day of the current streak (2), filled from the left.
    expect(days.querySelectorAll('.is-complete')).toHaveLength(2)
    expect(days.children[0]).toHaveClass('is-complete')
    expect(days.children[1]).toHaveClass('is-complete')
    expect(days.children[2]).not.toHaveClass('is-complete')
    expect(screen.getByRole('region', { name: 'My goal' })).toBeInTheDocument()
    // No unfinished attempt: "For you next" is hidden instead of showing sample data.
    expect(screen.queryByRole('region', { name: 'For you next' })).toBeNull()
    expect(screen.queryByText('Reading: Matching headings')).toBeNull()
  })

  it('offers the unfinished attempt in "For you next"', async () => {
    const server = mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/progress/summary': { body: { data: summary() } },
      'GET /api/v1/attempts': {
        body: listOf([
          {
            id: 'ATT7',
            mode: 'PART_TEST',
            status: 'IN_PROGRESS',
            result_status: 'PENDING',
            exam: { id: 'E7', slug: 'listening-part-3', title: 'Listening Part 3', kind: 'PART_TEST', skill: 'LISTENING', module: 'ACADEMIC', version: 1 },
            started_at: '2026-12-05T10:00:00+07:00',
            deadline_at: null,
            submitted_at: null,
            expired_at: null,
            score: null,
          },
        ]),
      },
    })
    renderApp('/dashboard/progress')
    const next = await screen.findByRole('region', { name: 'For you next' }, wait)
    // Only attempts that already count for the monthly quota are offered.
    expect(server.calls.some((c) => c.path === '/api/v1/attempts?status=IN_PROGRESS&counted=1&per_page=1')).toBe(true)
    expect(within(next).getByText('Listening Part 3')).toBeInTheDocument()
    expect(within(next).getByRole('link', { name: 'Continue test' })).toHaveAttribute('href', '/exam/attempts/ATT7')
  })

  it('shows the streak and goal cards with zero data when there is no activity, and no promotion', async () => {
    const server = mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/progress/summary': { body: { data: empty() } },
    })
    renderApp('/dashboard/progress')
    await screen.findByText('No band yet', undefined, wait)
    const rail = document.querySelector<HTMLElement>('.dash__rail')!
    const streakTrigger = await within(rail).findByRole('button', { name: 'Study streak (0)' }, wait)
    await userEvent.setup().hover(streakTrigger)
    const streak = await screen.findByRole('region', { name: 'Study streak' }, wait)
    expect(within(streak).getByText('0-day streak')).toBeInTheDocument()
    const goal = within(rail).getByRole('region', { name: 'My goal' })
    expect(within(goal).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
    expect(within(goal).getByText('0 / 60 min')).toBeInTheDocument()
    expect(within(rail).queryByRole('region', { name: 'Special offer' })).toBeNull()
    expect(server.count('GET', '/api/v1/progress/summary')).toBeGreaterThan(0)
  })

  it('shows the goal from real study time and switches period', async () => {
    const data = summary()
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/progress/summary': { body: { data } } })
    renderApp('/dashboard/progress')
    const goal = await screen.findByRole('region', { name: 'My goal' }, wait)
    await userEvent.setup().click(within(goal).getByRole('button', { name: 'Weekly' }))
    expect(within(goal).getByRole('button', { name: 'Weekly' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(goal).getByText(/\/ 480 min/)).toBeInTheDocument()
  })

  it('translates the page and the rail to Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser({ locale: 'vi' }) } }, 'GET /api/v1/progress/summary': { body: { data: summary() } } })
    renderApp('/dashboard/progress')
    expect(await screen.findByRole('heading', { name: 'Tổng quan tiến độ' }, wait)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Hiệu suất' }, wait)).toBeInTheDocument()
    // The streak card opens from the header.
    await userEvent.setup().hover(await screen.findByRole('button', { name: /^Chuỗi ngày học/ }, wait))
    expect(await screen.findByRole('region', { name: 'Chuỗi ngày học' }, wait)).toBeInTheDocument()
    expect(screen.getAllByText('Ước tính luyện tập, không phải điểm IELTS chính thức').length).toBeGreaterThan(0)
  })
})

describe('Progress details dialog', () => {
  const attempt = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    mode: 'PART_TEST',
    status: 'SUBMITTED',
    result_status: 'COMPLETE',
    exam: { id: `E${id}`, slug: `exam-${id}`, title: `Test ${id}`, kind: 'PART_TEST', skill: 'LISTENING', module: 'ACADEMIC', version: 1 },
    started_at: '2026-12-05T09:30:00+07:00',
    deadline_at: null,
    submitted_at: '2026-12-05T10:00:00+07:00',
    expired_at: null,
    score: { raw_score: 7, raw_max: 10, percentage: 70, band: 6.0 },
    ...over,
  })
  const page = (data: unknown[], current = 1, last = 1) => ({ data, links: {}, meta: { current_page: current, per_page: 10, total: data.length, last_page: last } })

  function server(over: Record<string, unknown> = {}, user = makeUser({ learning_goals: { target_band: 7.0, exam_date: null, study_purpose: null, current_level: null } })) {
    return mockServer({
      'GET /api/v1/me': { body: { data: user } },
      'GET /api/v1/progress/summary': { body: { data: summary() } },
      'GET /api/v1/attempts': (url: URL) =>
        url.searchParams.get('page') === '2'
          ? { body: page([attempt('A11')], 2, 2) }
          : {
              body: page(
                [
                  attempt('A1'),
                  attempt('A2', {
                    mode: 'FULL_MOCK',
                    exam: { id: 'EF', slug: 'full', title: 'Full Mock', kind: 'FULL_MOCK', skill: null, module: 'ACADEMIC', version: 1 },
                    score: { raw_score: 55, raw_max: 80, percentage: 68.75, band: null, bands: [{ skill: 'LISTENING', raw_score: 30, raw_max: 40, band: 7.0 }, { skill: 'READING', raw_score: 25, raw_max: 40, band: 6.0 }] },
                  }),
                ],
                1,
                2,
              ),
            },
      ...(over as Record<string, never>),
    })
  }

  it('opens on the Skills tab from the Skills link: band, change, target progress, and review', async () => {
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/progress')
    const skills = await screen.findByRole('region', { name: 'Skills Overview' }, wait)
    await user.click(within(skills).getByRole('button', { name: 'View details' }))
    const dialog = await screen.findByRole('dialog', { name: 'Progress details' }, wait)
    expect(within(dialog).getByRole('tab', { name: 'Skills' })).toHaveAttribute('aria-selected', 'true')
    expect(within(dialog).getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Activity', 'Skills', 'Courses', 'Test history', 'Practice'])
    const listening = within(dialog).getByText('Listening', { selector: 'strong' }).closest('article') as HTMLElement
    expect(within(listening).getByText('6.0')).toBeInTheDocument()
    expect(within(listening).getByText('+0.5')).toBeInTheDocument()
    expect(within(listening).getByText('Target: 7.0')).toBeInTheDocument()
    expect(within(listening).getByRole('progressbar', { name: 'Listening goal progress' })).toHaveAttribute('aria-valuenow', '86')
    expect(within(listening).getByText('Improving steadily')).toBeInTheDocument()
    expect(within(listening).getByText('Average accuracy: 72%')).toBeInTheDocument()
    const reading = within(dialog).getByText('Reading', { selector: 'strong' }).closest('article') as HTMLElement
    expect(within(reading).getByText('Goal reached')).toBeInTheDocument()
    expect(within(dialog).queryByText('No data yet')).toBeNull()
    // Same card design with zeros.
    const writing = within(dialog).getByText('Writing', { selector: 'strong' }).closest('article') as HTMLElement
    expect(within(writing).getByRole('progressbar', { name: 'Writing goal progress' })).toHaveAttribute('aria-valuenow', '0')
    expect(within(dialog).getByText('Skill band trends')).toBeInTheDocument()
    expect(within(dialog).getByText(ESTIMATE)).toBeInTheDocument()
  })

  it('switches to Activity and reads the summary range of the chosen option, then closes with Escape', async () => {
    const user = userEvent.setup()
    const srv = server()
    renderApp('/dashboard/progress')
    const activity = await screen.findByRole('region', { name: 'Learning Activity' }, wait)
    await user.click(within(activity).getByRole('button', { name: 'See all your activity' }))
    const dialog = await screen.findByRole('dialog', { name: 'Progress details' }, wait)
    expect(within(dialog).getByRole('tab', { name: 'Activity' })).toHaveAttribute('aria-selected', 'true')
    // Default "12 months" is the `all` range (up to 365 days of by_day).
    await waitFor(() => expect(srv.calls.some((c) => c.path === '/api/v1/progress/summary?range=all')).toBe(true))
    expect(await within(dialog).findByText('1h 30m', undefined, wait)).toBeInTheDocument()
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Time range' }), 'week')
    await waitFor(() => expect(srv.calls.some((c) => c.path === '/api/v1/progress/summary?range=week')).toBe(true))
    expect(await within(dialog).findByText('You studied for 1h 30m across 7 time periods.', undefined, wait)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('tab', { name: 'Skills' }))
    expect(within(dialog).getByRole('tab', { name: 'Skills' })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Progress details' })).toBeNull())
  })

  it('lists the full history from GET /attempts with score, band (per skill for a full mock) and paging', async () => {
    const user = userEvent.setup()
    const srv = server()
    renderApp('/dashboard/progress')
    const history = await screen.findByRole('region', { name: 'Test history' }, wait)
    await user.click(within(history).getByRole('button', { name: 'View all' }))
    const dialog = await screen.findByRole('dialog', { name: 'Progress details' }, wait)
    expect(within(dialog).getByRole('tab', { name: 'Test history' })).toHaveAttribute('aria-selected', 'true')
    expect(await within(dialog).findByRole('link', { name: 'Test A1' }, wait)).toHaveAttribute('href', '/dashboard/attempts/A1/result')
    expect(within(dialog).getByText('7 / 10', { selector: 'td' })).toBeInTheDocument()
    expect(within(dialog).getByText('Listening 7.0, Reading 6.0')).toBeInTheDocument()
    expect(within(dialog).getByText(ESTIMATE)).toBeInTheDocument()
    expect(srv.calls.some((c) => c.path === '/api/v1/attempts?page=1&per_page=10')).toBe(true)
    await user.click(within(dialog).getByRole('button', { name: 'Next' }))
    expect(await within(dialog).findByRole('link', { name: 'Test A11' }, wait)).toBeInTheDocument()
  })

  it('shows empty states in the Activity and History tabs', async () => {
    const user = userEvent.setup()
    server({ 'GET /api/v1/progress/summary': { body: { data: empty() } }, 'GET /api/v1/attempts': { body: page([]) } }, makeUser())
    renderApp('/dashboard/progress')
    const skills = await screen.findByRole('region', { name: 'Skills Overview' }, wait)
    await user.click(within(skills).getByRole('button', { name: 'View details' }))
    const dialog = await screen.findByRole('dialog', { name: 'Progress details' }, wait)
    expect(within(dialog).queryByText('No data yet')).toBeNull()
    // The skill band trends chart stays visible with zero data.
    expect(within(dialog).getByText('Skill band trends')).toBeInTheDocument()
    expect(within(dialog).getAllByRole('progressbar')).toHaveLength(4)
    await user.click(within(dialog).getByRole('tab', { name: 'Activity' }))
    expect(await within(dialog).findByText('No study activity in this period yet.', undefined, wait)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('tab', { name: 'Test history' }))
    expect(await within(dialog).findByText('You have not taken a test yet.', undefined, wait)).toBeInTheDocument()
  })
})

describe('one-week activity days', () => {
  it('keeps a column for every day Monday to Sunday and flags the days after today as future', () => {
    const days = weekDays([{ date: '2026-12-07', seconds: 600, attempts: 1 }], mondayOf('2026-12-09'), '2026-12-09')
    expect(days.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(days.map((d) => d.future)).toEqual([false, false, false, true, true, true, true])
    expect(days[0]).toMatchObject({ seconds: 600, attempts: 1 })
    expect(days[3]).toMatchObject({ seconds: 0, attempts: 0 })
  })

  it('finds the Monday of a week, and today in the summary timezone', () => {
    expect(mondayOf('2026-12-13')).toBe('2026-12-07')
    expect(mondayOf('2026-12-07')).toBe('2026-12-07')
    // 20:00 UTC on Dec 6 is already Dec 7 in Vietnam.
    expect(todayIn('Asia/Ho_Chi_Minh', new Date('2026-12-06T20:00:00Z'))).toBe('2026-12-07')
  })
})

describe('Progress page: practice', { timeout: 30_000 }, () => {
  const V = '/api/v1/vocabulary'
  const words = (over = {}) => ({ NEW: 20, LEARNING: 35, REVIEWING: 45, MASTERED: 28, total: 128, leech: 0, suspended: 0, ...over })
  const vocabProgress = (over = {}) => ({
    body: {
      data: {
        words: words(),
        due_today: 12,
        goal: { daily_new_cards: 10, new_today: 6, reviewed_today: 18, met_today: false },
        last_14_days: [{ date: '2026-12-05', reviews: 10, accuracy: 0.8 }, { date: '2026-12-06', reviews: 4, accuracy: 0.75 }],
        accuracy_14d: 0.82,
        retention: { days: 30, min_box: 3, reviews: 40, rate: 0.88 },
        words_learned_7d: 9,
        lab_accuracy_30d: [
          { category: 'PHONE', answered: 8, correct: 6, accuracy: 0.75 },
          { category: 'ADDRESS', answered: 2, correct: 1, accuracy: 0.5 },
        ],
        ...over,
      },
    },
  })
  const game = (name: string, over = {}) => ({ game: name, sessions: 0, best_score_pct: null, avg_score_pct_30d: null, last_score_pct: null, last_played_at: null, ...over })
  const routes = (over: Record<string, unknown> = {}) => ({
    'GET /api/v1/me': { body: { data: makeUser() } },
    'GET /api/v1/progress/summary': { body: { data: summary() } },
    [`GET ${V}/progress`]: vocabProgress(),
    [`GET ${V}/games/stats`]: { body: { data: [game('MULTIPLE_CHOICE', { sessions: 12, best_score_pct: 100, avg_score_pct_30d: 80 }), game('TYPE_WORD', { sessions: 5, best_score_pct: 80, avg_score_pct_30d: 50 })] } },
    [`GET ${V}/spelling/stats`]: { body: { data: [{ category: 'PHONE', level: 2, sessions: 5, best_score_pct: 90, avg_score_pct_30d: 74, last_score_pct: 80, last_played_at: '2026-12-05T10:00:00Z' }] } },
    [`GET ${V}/spelling/mistakes`]: { body: { count: 1, data: [{ id: 1, category: 'DATE_TIME', level: 1, expected: 'Wednesday', miss_count: 3, last_missed_at: '2026-12-01T00:00:00Z' }] } },
    ...over,
  })
  const section = async () => (await screen.findByRole('heading', { level: 2, name: 'Practice' }, wait)).closest('section')!

  it('summarises words and the three accuracies, and switches the review chart', async () => {
    const user = userEvent.setup()
    mockServer(routes() as never)
    renderApp('/dashboard/progress')

    const practice = within(await section())
    expect(await practice.findByText('28 / 128', undefined, wait)).toBeInTheDocument()
    expect(practice.getByText('82%')).toBeInTheDocument()
    expect(practice.getByText('70%')).toBeInTheDocument() // spelling: 7 of 10
    expect(practice.getByText('65%')).toBeInTheDocument() // games: mean of 80 and 50
    expect(practice.getByText('30 days, average of 2 games')).toBeInTheDocument()
    expect(practice.getByText('75%')).toBeInTheDocument() // spelling bar of PHONE
    await user.click(practice.getByRole('button', { name: 'Accuracy' }))
    expect(practice.getByRole('button', { name: 'Accuracy' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens the details on the Practice tab with spelling, games and misspelt items', async () => {
    const user = userEvent.setup()
    mockServer(routes() as never)
    renderApp('/dashboard/progress')

    await user.click(await screen.findByRole('button', { name: 'View practice details' }, wait))
    const dialog = within(await screen.findByRole('dialog', { name: 'Progress details' }, wait))
    expect(dialog.getByRole('tab', { name: 'Practice' })).toHaveAttribute('aria-selected', 'true')
    const spelling = await dialog.findByRole('table', { name: 'Spelling' }, wait)
    expect(within(spelling).getByRole('row', { name: /Phone/ })).toHaveTextContent('274%90%5')
    expect(within(dialog.getByRole('table', { name: 'Games' })).getByRole('row', { name: /Multiple choice/ })).toHaveTextContent('80%100%12')
    expect(await within(dialog.getByRole('table', { name: 'Often misspelt' })).findByText('Wednesday')).toBeInTheDocument()
  })

  it('invites a learner who has not practised', async () => {
    mockServer(
      routes({
        [`GET ${V}/progress`]: vocabProgress({ words: words({ NEW: 0, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 0 }), last_14_days: [], lab_accuracy_30d: [] }),
        [`GET ${V}/games/stats`]: { body: { data: [] } },
        [`GET ${V}/spelling/stats`]: { body: { data: [] } },
      }) as never,
    )
    renderApp('/dashboard/progress')

    const practice = within(await section())
    expect(await practice.findByRole('link', { name: 'Go to Practice' }, wait)).toHaveAttribute('href', '/dashboard/practice')
  })

  it('offers a retry when the practice numbers cannot be loaded', async () => {
    mockServer(routes({ [`GET ${V}/progress`]: { status: 422, body: { message: 'boom', code: 'server_error' } } }) as never)
    renderApp('/dashboard/progress')

    const practice = within(await section())
    expect(await practice.findByRole('button', { name: /again|retry/i }, wait)).toBeInTheDocument()
  })
})
