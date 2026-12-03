import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttemptSummary, StudentContent } from '../../api'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeAttempt, makeContent, makeExam, makeExamDetail, NOW, PRACTICE_CONFIG } from './examFixtures'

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
          makeExam({ id: 'EX2', slug: 'practice-2', title: 'Listening Practice 2', kind: 'PRACTICE', access: { allowed: false, feature_key: 'listening', cost: 0 } }),
        ]),
      },
    })
    renderApp('/dashboard/exams')
    expect(await screen.findByText('Listening Test 1', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Listening Practice 2')).toBeInTheDocument()
    expect(screen.getByText('Package required')).toBeInTheDocument()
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
      ...detail({ kind: 'PRACTICE', config: PRACTICE_CONFIG, time_limit_seconds: null }),
      [START]: { body: { data: makeAttempt({ mode: 'PRACTICE', config: PRACTICE_CONFIG, deadline_at: null }), meta: { resumed: false } } },
      'POST /api/v1/attempts/ATT1/resume': { body: { data: makeAttempt({ status: 'SUBMITTED', content: null, submitted_at: NOW }) } },
    })
    open()
    await user.dblClick(await startButton())
    await waitFor(() => expect(server.count('POST', '/api/v1/exams/listening-test-1/attempts')).toBe(1), wait)
    const call = server.calls.find((c) => c.path.endsWith('/listening-test-1/attempts'))
    expect(call?.headers['Idempotency-Key']).toEqual(expect.any(String))
    expect(call?.body).toMatchObject({ mode: 'PRACTICE', client_id: expect.any(String) })
    expect(await screen.findByRole('heading', { name: 'Your answers were submitted' }, wait)).toBeInTheDocument()
  })

  it('shows the blocked state with a packages link when the package does not cover the exam', async () => {
    mockServer(detail({ access: { allowed: false, feature_key: 'listening', cost: 1 } }))
    open()
    expect(await screen.findByText('A package is required', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View packages' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
  })

  it('shows the blocked state when starting is refused (403 entitlement_required), including a start that would resume', async () => {
    const user = userEvent.setup()
    mockServer({
      ...detail({ kind: 'PRACTICE', config: PRACTICE_CONFIG, time_limit_seconds: null }),
      [START]: { status: 403, body: { message: 'x', code: 'forbidden', reason: 'entitlement_required' } },
    })
    open()
    await user.click(await startButton())
    expect(await screen.findByText('A package is required', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View packages' })).toHaveAttribute('href', '/packages')
  })

  it('tells the learner about the daily practice limit (429 practice_start_limit) and not the generic rate message', async () => {
    const user = userEvent.setup()
    mockServer({
      ...detail({ kind: 'PRACTICE', config: PRACTICE_CONFIG, time_limit_seconds: null }),
      [START]: { status: 429, body: { message: 'Too many practice starts.', code: 'too_many_requests', reason: 'practice_start_limit' } },
    })
    open()
    await user.click(await startButton())
    expect(await screen.findByText(/limit of practice starts for today/, undefined, wait)).toBeInTheDocument()
    expect(screen.queryByText(/Too many attempts to start/)).toBeNull()
    // The learner can try again later: the button is usable again.
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
  })

  it('shows the generic message for any other 429', async () => {
    const user = userEvent.setup()
    mockServer({
      ...detail({ kind: 'PRACTICE', config: PRACTICE_CONFIG, time_limit_seconds: null }),
      [START]: { status: 429, body: { message: 'Slow down', code: 'too_many_requests' } },
    })
    open()
    await user.click(await startButton())
    expect(await screen.findByText(/Too many attempts to start/, undefined, wait)).toBeInTheDocument()
  })

  it('offers Continue instead of Start when an attempt is in progress', async () => {
    mockServer(detail({ active_attempt_id: 'ATT9' }))
    open()
    expect(await screen.findByText('You have an attempt in progress', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/exam/attempts/ATT9')
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
  })
})

describe('attempt history', () => {
  const row = (over: Partial<AttemptSummary>): AttemptSummary => ({
    id: 'ATT1',
    mode: 'PART_TEST',
    status: 'SUBMITTED',
    result_status: 'COMPLETE',
    exam: makeAttempt().exam,
    started_at: NOW,
    deadline_at: null,
    submitted_at: NOW,
    expired_at: null,
    score: { raw_score: 7, raw_max: 9, percentage: 77.8 },
    ...over,
  })

  it('links finished attempts to the result, a running one to the player, and an abandoned one to nothing', async () => {
    mockServer({
      ...me,
      'GET /api/v1/attempts': {
        body: listOf([
          row({ id: 'DONE' }),
          row({ id: 'RUN', status: 'IN_PROGRESS', result_status: 'PENDING', score: null, submitted_at: null }),
          row({ id: 'GONE', status: 'ABANDONED', result_status: 'PENDING', score: null, submitted_at: null }),
        ]),
      },
    })
    renderApp('/dashboard/attempts')
    await waitFor(() => expect(screen.getAllByRole('link', { name: 'View result' }).length).toBeGreaterThan(0), wait)
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(links).toContain('/dashboard/attempts/DONE/result')
    expect(links).toContain('/exam/attempts/RUN')
    expect(links.some((h) => h?.includes('GONE'))).toBe(false)
    expect(screen.getByText('7 / 9')).toBeInTheDocument()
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

  it('shows the raw score as a practice estimate and never a band', async () => {
    mockServer({ ...me, [RESULT]: result({}) })
    renderApp('/dashboard/attempts/ATT1/result')
    expect(await screen.findByText('Raw score', undefined, wait)).toBeInTheDocument()
    expect(document.body.textContent).toMatch(/5\s*\/\s*9/)
    expect(screen.getByText(/practice estimate/)).toBeInTheDocument()
    expect(screen.queryByText(/^Band/i)).toBeNull()
    expect(screen.getByText('Detailed feedback is not shown for this attempt.')).toBeInTheDocument()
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
