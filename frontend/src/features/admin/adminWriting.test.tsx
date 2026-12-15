import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminWritingQueueRow, AdminWritingSubmission } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { parseCriterion } from './writingScore'

const wait = { timeout: 8000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const A = '/api/v1/admin/writing'
const AI = { task_response: 6.5, coherence_cohesion: 6, lexical_resource: 6.5, grammatical_range: 6 }

const row = (over: Partial<AdminWritingQueueRow> = {}): AdminWritingQueueRow => ({
  id: 'SUB1',
  source: 'EXAMINER',
  status: 'PENDING',
  evaluation_status: null,
  error_code: null,
  band: null,
  attempt_id: 'ATT1',
  exam_title: 'Writing Test 1',
  mode: 'SKILL_TEST',
  student: { id: 7, name: 'Binh Tran' },
  task_type: 'WRITING_TASK_2',
  word_count: 263,
  submitted_at: '2026-12-10T08:00:00Z',
  created_at: '2026-12-10T08:00:00Z',
  evaluated_at: null,
  ...over,
})

const submission = (over: Partial<AdminWritingSubmission> = {}): AdminWritingSubmission => ({
  submission_id: 'SUB1',
  attempt_id: 'ATT1',
  mode: 'SKILL_TEST',
  exam: { title: 'Writing Test 1' },
  student: { id: 7, name: 'Binh Tran' },
  task: { question_id: 'WQ2', task_type: 'WRITING_TASK_2', prompt: 'Discuss both views.', image_asset_id: null, min_words: 250 },
  essay: 'Some people think that technology helps.',
  word_count: 6,
  submitted_at: '2026-12-10T08:00:00Z',
  records: [
    { id: 'R1', source: 'AI', status: 'ESTIMATED', evaluation_status: 'COMPLETED', error_code: null, band: 6.5, criteria: AI, feedback: 'Good structure.', feedback_language: 'en', rubric_version: 'v1', provider: 'gemini', model: 'm', evaluator: null, examiner_comments: null, created_at: '2026-12-10T08:05:00Z', evaluated_at: '2026-12-10T08:05:00Z' },
  ],
  ...over,
})

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  setViewport(1440)
})
afterEach(() => {
  cleanup()
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('parseCriterion', () => {
  it('accepts 0 to 9 in steps of 0.5 and nothing else', () => {
    expect(parseCriterion('0')).toBe(0)
    expect(parseCriterion('6.5')).toBe(6.5)
    expect(parseCriterion('9')).toBe(9)
    for (const bad of ['', ' ', '9.5', '-1', '6.3', 'abc']) expect(parseCriterion(bad)).toBeNull()
  })
})

describe('Admin Writing queue', () => {
  it('lists the pending queue by default and asks for another filter through the tabs', async () => {
    const asked: string[] = []
    mockServer({
      ...admin,
      [`GET ${A}/queue`]: (url) => {
        asked.push(url.searchParams.get('filter') ?? '')
        return { body: { ...listOf([row()]), meta: { filter: 'pending', current_page: 1, last_page: 1, per_page: 20, total: 1 } } }
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/writing')
    const link = await screen.findByRole('link', { name: 'Binh Tran' }, wait)
    expect(link).toHaveAttribute('href', '/admin/writing/SUB1')
    expect(screen.getByRole('tab', { name: 'Awaiting examiner', selected: true })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'AI failed' }))
    await waitFor(() => expect(asked).toContain('failed'), wait)
    expect(asked[0]).toBe('pending')
  })

  it('marks AI rows as Estimate and examiner rows as Verified, in text', async () => {
    mockServer({
      ...admin,
      [`GET ${A}/queue`]: {
        body: {
          ...listOf([row({ id: 'S1', source: 'AI', status: 'ESTIMATED', evaluation_status: 'COMPLETED', band: 6.5 }), row({ id: 'S2', student: { id: 8, name: 'Chi Le' }, source: 'EXAMINER', status: 'VERIFIED', band: 7 })]),
          meta: { filter: 'ai_done', current_page: 1, last_page: 1, per_page: 20, total: 2 },
        },
      },
    })
    renderApp('/admin/writing?filter=ai_done')
    await screen.findByRole('link', { name: 'Chi Le' }, wait)
    expect(screen.getAllByText('Estimate', { selector: '.badge' }).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Verified', { selector: '.badge' }).length).toBeGreaterThan(0)
  })
})

describe('Admin Writing submission', () => {
  const open = (extra: Record<string, ServerReply> = {}) =>
    mockServer({ ...admin, [`GET ${A}/submissions/SUB1`]: { body: { data: submission() } }, ...extra })

  it('shows the prompt, the essay and the AI estimate labelled as an estimate', async () => {
    open()
    renderApp('/admin/writing/SUB1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Writing submission' }, wait)).toBeInTheDocument()
    expect(screen.getByText('Discuss both views.')).toBeInTheDocument()
    expect(screen.getByText('Some people think that technology helps.')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Evaluation history' })).getByText('Estimate', { selector: '.badge' })).toBeInTheDocument()
    expect(screen.getByText('Good structure.')).toBeInTheDocument()
  })

  it('does not send an invalid score: each criterion must be 0 to 9 in steps of 0.5', async () => {
    const server = open()
    const user = userEvent.setup()
    renderApp('/admin/writing/SUB1')
    await user.type(await screen.findByLabelText('Task response', undefined, wait), '9.7')
    await user.click(screen.getByRole('button', { name: 'Submit as verified' }))
    expect(await screen.findAllByText('Enter a number from 0 to 9 in steps of 0.5.')).toHaveLength(4)
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('submits the four criteria and the comment as a verified score', async () => {
    const server = open({
      [`POST ${A}/submissions/SUB1/score`]: { status: 201, body: { data: { id: 'R2', status: 'VERIFIED', band: 6.5, criteria: AI } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/writing/SUB1')
    await user.type(await screen.findByLabelText('Task response', undefined, wait), '6.5')
    await user.type(screen.getByLabelText('Coherence and cohesion'), '6')
    await user.type(screen.getByLabelText('Lexical resource'), '6.5')
    await user.type(screen.getByLabelText('Grammatical range and accuracy'), '6')
    await user.type(screen.getByLabelText('Comment for the student'), 'Work on articles.')
    await user.click(screen.getByRole('button', { name: 'Submit as verified' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'POST' && c.path.endsWith('/score'))).toBe(true), wait)
    expect(server.calls.find((c) => c.path.endsWith('/score'))?.body).toEqual({
      criteria: { task_response: 6.5, coherence_cohesion: 6, lexical_resource: 6.5, grammatical_range: 6 },
      comment: 'Work on articles.',
    })
    expect(await screen.findByText('Verified score saved (band 6.5).', undefined, wait)).toBeInTheDocument()
  })

  it('shows the server field errors of a 422', async () => {
    open({
      [`POST ${A}/submissions/SUB1/score`]: { status: 422, body: { message: 'Invalid', code: 'validation_failed', errors: { 'criteria.lexical_resource': ['The lexical resource must be a multiple of 0.5.'] } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/writing/SUB1')
    for (const [label, v] of [['Task response', '6'], ['Coherence and cohesion', '6'], ['Lexical resource', '6'], ['Grammatical range and accuracy', '6']] as const) {
      await user.type(await screen.findByLabelText(label, undefined, wait), v)
    }
    await user.click(screen.getByRole('button', { name: 'Submit as verified' }))
    expect(await screen.findByText('The lexical resource must be a multiple of 0.5.', undefined, wait)).toBeInTheDocument()
  })
})
