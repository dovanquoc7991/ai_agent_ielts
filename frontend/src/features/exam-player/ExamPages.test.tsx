import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudentContent } from '../../api'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { makePlan, planReply } from '../../test/planHelpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeAttempt, makeContent, makeExam, makeExamDetail, NOW, UNTIMED_CONFIG } from './examFixtures'

const wait = { timeout: 5000 }
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const DETAIL = 'GET /api/v1/exams/listening-test-1'
const START = 'POST /api/v1/exams/listening-test-1/attempts'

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

describe('Listening catalog', () => {
  it('lists published exams with their mode, question count and access state', async () => {
    mockServer({
      ...me,
      'GET /api/v1/exams': {
        body: listOf([
          makeExam(),
          makeExam({ id: 'EX2', slug: 'practice-2', title: 'Listening Practice 2', kind: 'SKILL_TEST', access: { allowed: false, reason: 'quota_exceeded' } }),
        ]),
      },
    })
    renderApp('/dashboard/exams')
    expect(await screen.findByText('Listening Test 1', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Listening Practice 2')).toBeInTheDocument()
    const locked = screen.getByRole('article', { name: 'Listening Practice 2' })
    expect(within(locked).getByText('Monthly limit reached')).toBeInTheDocument()
    expect(within(locked).getByRole('link', { name: 'Upgrade for more tests' })).toHaveAttribute('href', '/packages')
    expect(within(screen.getByRole('article', { name: 'Listening Test 1' })).queryByText('Monthly limit reached')).toBeNull()
  })

  it('has a Full tests tab that asks for FULL_MOCK sets without a skill, and shows this month\'s remaining starts', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...me,
      'GET /api/v1/me/plan': planReply(makePlan('FREE', { PART_TEST: { used: 2 } })),
      'GET /api/v1/exams': (url) =>
        url.searchParams.get('kind') === 'FULL_MOCK'
          ? { body: listOf([makeExam({ id: 'F1', slug: 'mock-1', title: 'Full Mock 1', kind: 'FULL_MOCK', skill: null, is_new: true })]) }
          : { body: listOf([makeExam()]) },
    })
    renderApp('/dashboard/exams')
    await screen.findByText('Listening Test 1', undefined, wait)
    expect(await screen.findByText('Part tests left this month: 3', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Full tests left this month: 1')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Full tests' }))
    const card = await screen.findByRole('article', { name: 'Full Mock 1' }, wait)
    expect(within(card).getByText('Full test')).toBeInTheDocument()
    expect(within(card).getByText('New')).toBeInTheDocument()
    const asked = server.calls.filter((c) => c.path.startsWith('/api/v1/exams?') && c.path.includes('kind=FULL_MOCK'))
    expect(asked.length).toBeGreaterThan(0)
    expect(asked.every((c) => !c.path.includes('skill='))).toBe(true)
    // No type filter on the full-test tab.
    expect(screen.queryByRole('combobox', { name: 'Type' })).toBeNull()
  })

  it('links Continue on a card straight to the running attempt', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': { body: listOf([makeExam({ active_attempt_id: 'ATT7', access: { allowed: false, reason: 'quota_exceeded' } })]) } })
    renderApp('/dashboard/exams')
    const card = await screen.findByRole('article', { name: 'Listening Test 1' }, wait)
    expect(within(card).getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/exam/attempts/ATT7')
    expect(within(card).queryByText('Monthly limit reached')).toBeNull()
  })

  it('shows an empty state when nothing is published', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': { body: listOf([]) } })
    renderApp('/dashboard/exams')
    expect(await screen.findByText('No listening tests yet', undefined, wait)).toBeInTheDocument()
  })
})

describe('exam detail and start', () => {
  const detail = (over = {}): Record<string, ServerReply> => ({ ...me, [DETAIL]: { body: { data: makeExamDetail(over) } } })
  const open = () => renderApp('/dashboard/exams/listening-test-1')
  const startButton = () => screen.findByRole('button', { name: 'Start' }, wait)

  it('shows the mode, the time limit and rules taken from the exam config', async () => {
    mockServer(detail())
    open()
    expect(await screen.findByRole('heading', { level: 1, name: 'Listening Test 1' }, wait)).toBeInTheDocument()
    expect(screen.getByText('30 minutes')).toBeInTheDocument()
    expect(screen.getByText('Before you start')).toBeInTheDocument()
  })

  it('requires the once-only audio acknowledgement before a Part Test can start', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...detail(), [START]: { body: { data: makeAttempt(), meta: { resumed: false } } } })
    open()
    expect(await startButton()).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /plays once/ }))
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
    expect(server.count('POST', '/api/v1/exams/listening-test-1/attempts')).toBe(0)
  })

  it('starts once with an Idempotency-Key and a client id even on a double click, then opens the player', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...detail({ kind: 'SKILL_TEST', config: UNTIMED_CONFIG, time_limit_seconds: null }),
      [START]: { body: { data: makeAttempt({ mode: 'SKILL_TEST', config: UNTIMED_CONFIG, deadline_at: null }), meta: { resumed: false } } },
      'POST /api/v1/attempts/ATT1/resume': { body: { data: makeAttempt({ status: 'SUBMITTED', content: null, submitted_at: NOW }) } },
    })
    open()
    await user.dblClick(await startButton())
    await waitFor(() => expect(server.count('POST', '/api/v1/exams/listening-test-1/attempts')).toBe(1), wait)
    const call = server.calls.find((c) => c.path.endsWith('/listening-test-1/attempts'))
    expect(call?.headers['Idempotency-Key']).toEqual(expect.any(String))
    expect(call?.body).toMatchObject({ mode: 'SKILL_TEST', client_id: expect.any(String) })
    expect(await screen.findByRole('heading', { name: 'Your answers were submitted' }, wait)).toBeInTheDocument()
  })

  it('shows the monthly-limit notice with the plan, the reset date and an upgrade link when the catalog says the quota is used up', async () => {
    mockServer({
      ...detail({ access: { allowed: false, reason: 'quota_exceeded' } }),
      'GET /api/v1/me/plan': planReply(makePlan('FREE', { PART_TEST: { used: 5 } })),
    })
    open()
    expect(await screen.findByText('Monthly limit reached', undefined, wait)).toBeInTheDocument()
    expect(await screen.findByText(/monthly limit for part tests on your Basic plan \(5 per month\)/, undefined, wait)).toBeInTheDocument()
    expect(screen.getByText(/Your tests reset on January 1, 2027/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Upgrade plan' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
    expect(screen.getByText('Part tests left this month: 0')).toBeInTheDocument()
  })

  it('shows the monthly-limit notice when a start is refused (403 quota_exceeded), using the quota sent with the refusal', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...detail({ kind: 'SKILL_TEST', config: UNTIMED_CONFIG, time_limit_seconds: null }),
      [START]: {
        status: 403,
        body: {
          message: 'Limit reached.',
          code: 'forbidden',
          reason: 'quota_exceeded',
          quota: { mode: 'SKILL_TEST', tier: 'PLUS', limit: 50, used: 49, open: 1, remaining: 0, resets_at: '2027-02-01T00:00:00+07:00', timezone: 'Asia/Ho_Chi_Minh' },
          links: { pricing: '/pricing' },
        },
      },
    })
    open()
    await user.click(await startButton())
    expect(await screen.findByText('Monthly limit reached', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText(/monthly limit for skill tests on your Plus plan \(50 per month\)/)).toBeInTheDocument()
    expect(screen.getByText(/Your tests reset on February 1, 2027/)).toBeInTheDocument()
    expect(screen.getByText('You can still continue any test you have already started.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Upgrade plan' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
    // Nothing about packages or credits any more.
    expect(within(screen.getByRole('main')).queryByText(/package/i)).toBeNull()
    expect(server.count('POST', '/api/v1/exams/listening-test-1/attempts')).toBe(1)
  })

  it('tells the learner about the daily practice limit (429 practice_start_limit) and not the generic rate message', async () => {
    const user = userEvent.setup()
    mockServer({
      ...detail({ kind: 'SKILL_TEST', config: UNTIMED_CONFIG, time_limit_seconds: null }),
      [START]: { status: 429, body: { message: 'Too many practice starts.', code: 'too_many_requests', reason: 'practice_start_limit' } },
    })
    open()
    await user.click(await startButton())
    expect(await screen.findByText(/started many tests in the last 24 hours/, undefined, wait)).toBeInTheDocument()
    expect(screen.queryByText(/Too many attempts to start/)).toBeNull()
    // The learner can try again later: the button is usable again.
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
  })

  it('shows the generic message for any other 429', async () => {
    const user = userEvent.setup()
    mockServer({
      ...detail({ kind: 'SKILL_TEST', config: UNTIMED_CONFIG, time_limit_seconds: null }),
      [START]: { status: 429, body: { message: 'Slow down', code: 'too_many_requests' } },
    })
    open()
    await user.click(await startButton())
    expect(await screen.findByText(/Too many attempts to start/, undefined, wait)).toBeInTheDocument()
  })

  it('starts over from the Library (?restart=1): Start over sends restart: true and opens the new attempt', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...detail({ kind: 'SKILL_TEST', config: UNTIMED_CONFIG, time_limit_seconds: null, active_attempt_id: 'ATT9' }),
      [START]: { status: 201, body: { data: makeAttempt({ id: 'FRESH', mode: 'SKILL_TEST', config: UNTIMED_CONFIG, deadline_at: null }) } },
    })
    const { router } = renderApp('/dashboard/exams/listening-test-1?restart=1')
    // Continuing is still offered next to starting over.
    expect(await screen.findByText('You have an attempt in progress', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText(/Starting over ends your unfinished attempt/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Start over' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/exams/listening-test-1/attempts')).toBe(1), wait)
    expect(server.calls.find((c) => c.method === 'POST' && c.path.startsWith('/api/v1/exams/'))?.body).toEqual({ mode: 'SKILL_TEST', client_id: expect.any(String), restart: true })
    await waitFor(() => expect(router.state.location.pathname).toBe('/exam/attempts/FRESH'), wait)
  })

  it('sends no restart flag for a plain start, even with ?restart=1 when nothing is in progress', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...detail({ kind: 'SKILL_TEST', config: UNTIMED_CONFIG, time_limit_seconds: null }),
      [START]: { status: 201, body: { data: makeAttempt({ mode: 'SKILL_TEST', config: UNTIMED_CONFIG, deadline_at: null }) } },
    })
    renderApp('/dashboard/exams/listening-test-1?restart=1')
    await user.click(await startButton())
    await waitFor(() => expect(server.count('POST', '/api/v1/exams/listening-test-1/attempts')).toBe(1), wait)
    expect(server.calls.find((c) => c.method === 'POST' && c.path.startsWith('/api/v1/exams/'))?.body).toEqual({ mode: 'SKILL_TEST', client_id: expect.any(String) })
  })

  it('shows the visible exam title and the exam flag (skill or Full test) instead of the mode, and centres Back to Library next to Start', async () => {
    mockServer({ ...detail(), 'GET /api/v1/exams': { body: listOf([]) } })
    open()
    // The exam title is visible and bold at the top of the page.
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Listening Test 1' }, wait)
    expect(h1).toHaveClass('xs-title')
    expect(h1).not.toHaveClass('visually-hidden')
    expect(screen.queryByRole('navigation', { name: /breadcrumb/i })).toBeNull()
    const main = screen.getByRole('main')
    expect(within(main).getByText('Listening', { selector: '.badge' })).toBeInTheDocument()
    expect(within(main).queryByText('Part test', { selector: '.badge' })).toBeNull()
    expect(within(main).queryByText('Skill test', { selector: '.badge' })).toBeNull()
    const actions = (await startButton()).closest('.xs-start__actions') as HTMLElement
    const buttons = Array.from(actions.querySelectorAll('a, button'))
    expect(buttons.map((b) => b.textContent)).toEqual(['Back to Library', 'Start'])
    expect(within(actions).getByRole('link', { name: 'Back to Library' })).toHaveAttribute('href', '/dashboard/library')
    // The right rail is the Library's.
    expect(await within(document.querySelector<HTMLElement>('.dash__rail')!).findByRole('region', { name: 'Learning activity' }, wait)).toBeInTheDocument()
  })

  it('notes the latest completion under the flag, and nothing when never completed', async () => {
    mockServer(detail({ last_result: { attempt_id: 'D1', submitted_at: '2026-12-05T03:30:00Z', score: { raw_score: 7, raw_max: 9, percentage: 77.8, band: 6.0 } } }))
    open()
    await screen.findByRole('heading', { level: 1, name: 'Listening Test 1' }, wait)
    const note = screen.getByRole('main').querySelector('.last-result')
    expect(note?.textContent).toMatch(/^Last completed .+ · 7\/9 \(78%\) · Band 6\.0 est\.$/)
  })

  it('shows no completion note for an exam never completed', async () => {
    mockServer(detail())
    open()
    await screen.findByRole('heading', { level: 1, name: 'Listening Test 1' }, wait)
    expect(screen.getByRole('main').querySelector('.last-result')).toBeNull()
  })

  it('UPCOMING: says when the test opens and offers no Start', async () => {
    mockServer(detail({ schedule: { starts_at: '2026-12-20T02:00:00Z', ends_at: null, state: 'UPCOMING' }, access: { allowed: false, reason: 'exam_not_open' } }))
    open()
    expect(await screen.findByText('Opens soon', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText(/^This test opens on .+2026/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
    // Not the monthly-limit notice.
    expect(screen.queryByText('Monthly limit reached')).toBeNull()
    expect(screen.getByRole('link', { name: 'Back to Library' })).toBeInTheDocument()
  })

  it('CLOSED: says the test is closed and blocks a new start, while an attempt in progress can be continued', async () => {
    mockServer(detail({ schedule: { starts_at: null, ends_at: '2026-12-01T10:00:00Z', state: 'CLOSED' }, access: { allowed: false, reason: 'exam_closed' }, active_attempt_id: 'ATT9' }))
    open()
    expect(await screen.findByText('Closed', { selector: '.alert__title' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/exam/attempts/ATT9')
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
  })

  it('maps a start refused as exam_not_open to the "Opens soon" notice', async () => {
    const user = userEvent.setup()
    mockServer({
      ...detail({ kind: 'SKILL_TEST', config: UNTIMED_CONFIG, time_limit_seconds: null }),
      [START]: {
        status: 403,
        body: { message: 'Not open.', code: 'forbidden', reason: 'exam_not_open', schedule: { starts_at: '2026-12-20T02:00:00Z', ends_at: null, state: 'UPCOMING' } },
      },
    })
    open()
    await user.click(await startButton())
    expect(await screen.findByText('Opens soon', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('This test is not open yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
  })

  it('flags a full mock as "Full test"', async () => {
    mockServer(detail({ kind: 'FULL_MOCK', skill: null }))
    open()
    await screen.findByRole('heading', { level: 1, name: 'Listening Test 1' }, wait)
    expect(within(screen.getByRole('main')).getByText('Full test', { selector: '.badge' })).toBeInTheDocument()
  })

  it('offers Continue instead of Start when an attempt is in progress', async () => {
    mockServer(detail({ active_attempt_id: 'ATT9' }))
    open()
    expect(await screen.findByText('You have an attempt in progress', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/exam/attempts/ATT9')
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
  })
})

describe('attempts list (removed)', () => {
  it('has no /dashboard/attempts page any more: past tests are in Progress, results keep their own page', async () => {
    mockServer(me)
    renderApp('/dashboard/attempts')
    expect(await screen.findByRole('heading', { level: 1, name: /not found/i }, wait)).toBeInTheDocument()
  })
})

describe('result page', () => {
  const RESULT = 'GET /api/v1/attempts/ATT1/result'

  /** Puts a `result` on every question of the shared content fixture. */
  function reviewed(extra: Record<string, unknown>): StudentContent {
    const content = makeContent()
    for (const s of content.sections)
      for (const p of s.parts)
        for (const i of p.items)
          i.group.questions.forEach((q, n) => {
            q.result = { answer: n === 0 ? 'A' : null, is_correct: n === 0, marks_awarded: n === 0 ? 1 : 0, ...extra }
          })
    return content
  }
  const result = (over: Record<string, unknown>) => ({
    body: {
      data: {
        attempt: { id: 'ATT1', mode: 'PART_TEST', status: 'SUBMITTED', started_at: NOW, submitted_at: NOW, expired_at: null, time_taken_seconds: 600, exam: makeAttempt().exam },
        score: { raw_score: 5, raw_max: 9, percentage: 55.6, source: 'AUTO', status: 'COMPLETE' },
        band: null,
        review: null,
        ...over,
      },
    },
  })

  it('shows the exam title as a bold visible heading with the exam flag (no mode badge), a centred primary Browse tests button, and the Library rail', async () => {
    mockServer({ ...me, [RESULT]: result({}) })
    renderApp('/dashboard/attempts/ATT1/result')
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Listening Test 1' }, wait)
    expect(h1).toHaveClass('xs-title')
    expect(h1).not.toHaveClass('visually-hidden')
    const main = screen.getByRole('main')
    expect(within(main).getByText('Listening', { selector: '.badge' })).toBeInTheDocument()
    for (const mode of ['Full test', 'Skill test', 'Part test']) expect(within(main).queryByText(mode, { selector: '.badge' })).toBeNull()
    expect(within(main).queryByRole('heading', { name: 'Your result' })).toBeNull()
    expect(within(main).queryByRole('link', { name: 'My attempts' })).toBeNull()
    expect(within(main).queryByRole('navigation', { name: /breadcrumb/i })).toBeNull()
    const browse = within(main).getByRole('link', { name: 'Browse tests' })
    expect(browse).toHaveAttribute('href', '/dashboard/library')
    expect(browse).toHaveClass('btn--primary')
    expect(browse.closest('.xs-start--centered')).not.toBeNull()
    expect(await within(document.querySelector<HTMLElement>('.dash__rail')!).findByRole('region', { name: 'Learning activity' }, wait)).toBeInTheDocument()
  })

  it('shows the raw score as a practice estimate and no band when the server has none', async () => {
    mockServer({ ...me, [RESULT]: result({}) })
    renderApp('/dashboard/attempts/ATT1/result')
    expect(await screen.findByText('Raw score', undefined, wait)).toBeInTheDocument()
    expect(document.body.textContent).toMatch(/5\s*\/\s*9/)
    expect(screen.getByText(/practice estimate/)).toBeInTheDocument()
    expect(screen.queryByText(/Estimated band/)).toBeNull()
    expect(screen.getByText('Detailed feedback is not shown for this attempt.')).toBeInTheDocument()
  })

  it('shows the estimated band with the practice-estimate label', async () => {
    mockServer({ ...me, [RESULT]: result({ band: 6.5, bands: [{ skill: 'LISTENING', raw_score: 5, raw_max: 9, band: 6.5 }] }) })
    renderApp('/dashboard/attempts/ATT1/result')
    expect(await screen.findByText('Estimated band: 6.5', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Practice estimate, not an official IELTS score.')).toBeInTheDocument()
  })

  it('shows one band per skill for a full mock (no single band)', async () => {
    mockServer({
      ...me,
      [RESULT]: result({
        band: null,
        bands: [
          { skill: 'LISTENING', raw_score: 30, raw_max: 40, band: 7.0 },
          { skill: 'READING', raw_score: 25, raw_max: 40, band: 6.0 },
        ],
      }),
    })
    renderApp('/dashboard/attempts/ATT1/result')
    expect(await screen.findByText('Listening: band 7.0 (30 / 40)', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Reading: band 6.0 (25 / 40)')).toBeInTheDocument()
    expect(screen.queryByText(/Estimated band/)).toBeNull()
    expect(screen.getByText('Practice estimate, not an official IELTS score.')).toBeInTheDocument()
  })

  it('Part Test: shows per-question correctness only, with no correct answers, explanations or transcripts', async () => {
    mockServer({ ...me, [RESULT]: result({ review: reviewed({}) }) })
    renderApp('/dashboard/attempts/ATT1/result')
    expect((await screen.findAllByText('Correct', undefined, wait)).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Incorrect').length).toBeGreaterThan(0)
    expect(screen.queryByText('Correct answer:')).toBeNull()
    expect(screen.queryByText(/Explanation:/)).toBeNull()
    expect(screen.queryByText('Transcript')).toBeNull()
    // Unanswered questions (missing from the stored answers) are shown as "No answer".
    expect(screen.getAllByText('No answer').length).toBeGreaterThan(0)
  })

  it('Practice: shows the correct answers and explanations the API returns', async () => {
    mockServer({
      ...me,
      [RESULT]: result({ review: reviewed({ correct_answers: ['B'], explanation: 'The speaker says the cafe.' }) }),
    })
    renderApp('/dashboard/attempts/ATT1/result')
    expect((await screen.findAllByText(/Correct answer/, undefined, wait)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/The speaker says the cafe\./).length).toBeGreaterThan(0)
  })

  it('treats an abandoned attempt (404) as not found, without a result', async () => {
    mockServer({ ...me, [RESULT]: { status: 404, body: { message: 'x', code: 'not_found' } } })
    renderApp('/dashboard/attempts/ATT1/result')
    await waitFor(() => expect(screen.queryByText('Raw score')).toBeNull(), wait)
    expect(await screen.findByText(/not found|could not|does not exist/i, undefined, wait)).toBeInTheDocument()
  })

  it('points back to the player while the attempt is still running (409 attempt_not_finished)', async () => {
    mockServer({ ...me, [RESULT]: { status: 409, body: { message: 'x', code: 'conflict', reason: 'attempt_not_finished' } } })
    renderApp('/dashboard/attempts/ATT1/result')
    expect(await screen.findByText('This attempt is still in progress', undefined, wait)).toBeInTheDocument()
    const alert = screen.getByText('This attempt is still in progress').closest('[role]') ?? document.body
    expect(within(alert as HTMLElement).getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/exam/attempts/ATT1')
  })
})
