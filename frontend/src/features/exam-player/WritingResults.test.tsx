import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttemptWriting, WritingTask } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { NOW, makeWritingAttempt } from './examFixtures'

const wait = { timeout: 10_000 }
const CRITERIA = { task_response: 6.5, coherence_cohesion: 6, lexical_resource: 6.5, grammatical_range: 6 }
const REQ = 'POST /api/v1/attempts/WATT1/writing/WQ2/evaluation'

const task = (over: Partial<WritingTask> = {}): WritingTask => ({
  question_id: 'WQ2',
  task_type: 'WRITING_TASK_2',
  word_count: 263,
  min_words: 250,
  meets_min_words: true,
  status: 'NOT_REQUESTED',
  can_request: true,
  can_retry: false,
  unavailable_reason: null,
  estimate: null,
  verified: null,
  ...over,
})
const estimated = task({
  status: 'ESTIMATED',
  can_request: false,
  estimate: { label: 'ESTIMATE', status: 'COMPLETED', error_code: null, message: null, band: 6.5, criteria: CRITERIA, feedback: 'Good structure, watch your articles.', feedback_language: 'en', evaluated_at: NOW },
})
const writing = (tasks: WritingTask[], required = true): { body: { data: AttemptWriting } } => ({ body: { data: { consent: { required, version: 'v1' }, tasks } } })
const consent = { body: { data: { version: 'v1', consented: false, consented_at: null, disclosure: { en: 'Your essay text is sent to an AI service.', vi: 'Bài viết của bạn được gửi đến dịch vụ AI.' } } } }

function boot(tasks: WritingTask[], extra: Record<string, ServerReply> = {}, { required = true, mode = 'SKILL_TEST' }: { required?: boolean; mode?: string } = {}) {
  const attempt = makeWritingAttempt()
  const server = mockServer({
    'GET /api/v1/me': { body: { data: makeUser() } },
    'GET /api/v1/attempts/WATT1/result': {
      body: {
        data: {
          attempt: { id: 'WATT1', mode, status: 'SUBMITTED', started_at: NOW, submitted_at: NOW, expired_at: null, time_taken_seconds: 600, exam: attempt.exam },
          score: null,
          band: null,
          review: null,
          writing: tasks,
        },
      },
    },
    'GET /api/v1/attempts/WATT1/writing': writing(tasks, required),
    'GET /api/v1/ai-consent': consent,
    ...extra,
  })
  renderApp('/dashboard/attempts/WATT1/result')
  return server
}
const section = () => screen.findByRole('region', { name: 'Writing feedback' }, wait)

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1280)
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(async () => {
  cleanup()
  await new Promise((resolve) => setTimeout(resolve, 50))
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Writing results: labels', () => {
  it('labels an AI result as an Estimate with the disclaimer, never as verified', async () => {
    boot([estimated])
    const region = await section()
    expect(within(region).getByText('Estimate', { selector: '.badge' })).toBeInTheDocument()
    expect(within(region).getByText('Estimated band: 6.5')).toBeInTheDocument()
    expect(within(region).getByText(/not an official IELTS score/)).toBeInTheDocument()
    expect(within(region).getByText('Good structure, watch your articles.')).toBeInTheDocument()
    expect(within(region).queryByText('Verified', { selector: '.badge' })).toBeNull()
  })

  it('shows a verified score distinctly: Verified badge, its own band line and no estimate', async () => {
    boot([task({ status: 'VERIFIED', can_request: false, verified: { label: 'VERIFIED', band: 7, criteria: CRITERIA, comment: 'Well argued.', evaluated_at: NOW } })])
    const region = await section()
    expect(within(region).getByText('Verified', { selector: '.badge' })).toBeInTheDocument()
    expect(within(region).getByText('Verified band: 7.0')).toBeInTheDocument()
    expect(within(region).getByText('Well argued.')).toBeInTheDocument()
    expect(within(region).queryByText('Estimate', { selector: '.badge' })).toBeNull()
    expect(within(region).queryByRole('button', { name: 'Get AI estimate' })).toBeNull()
    expect(region.querySelector('.xs-eval--verified')).not.toBeNull()
  })

  it('says when the essay is below the minimum word guidance', async () => {
    boot([task({ word_count: 120, meets_min_words: false })])
    expect(await within(await section()).findByText(/below the 250-word guidance/)).toBeInTheDocument()
  })
})

describe('Writing results: consent and requests', () => {
  it('sends nothing before consent: the disclosure dialog comes first, cancel sends nothing', async () => {
    const user = userEvent.setup()
    const server = boot([task()])
    await user.click(await within(await section()).findByRole('button', { name: 'Get AI estimate' }))
    const dialog = await screen.findByRole('alertdialog', undefined, wait)
    expect(await within(dialog).findByText('Your essay text is sent to an AI service.', undefined, wait)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Not now' }))
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('records the consent first, then requests the evaluation in the chosen feedback language, then shows pending', async () => {
    const user = userEvent.setup()
    const order: string[] = []
    let now = task()
    const server = boot([task()], {
      'GET /api/v1/attempts/WATT1/writing': () => writing([now], order.includes('consent') ? false : true),
      'POST /api/v1/ai-consent': () => {
        order.push('consent')
        return consent
      },
      [REQ]: (_url, init) => {
        order.push(`evaluate:${(JSON.parse(String(init?.body)) as { feedback_language: string }).feedback_language}`)
        now = task({ status: 'PENDING', can_request: false })
        return { status: 202, body: { data: now } }
      },
    })
    const region = await section()
    await user.selectOptions(within(region).getByLabelText('Feedback language'), 'vi')
    await user.click(within(region).getByRole('button', { name: 'Get AI estimate' }))
    const dialog = await screen.findByRole('alertdialog', undefined, wait)
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'I agree and continue' })).toBeEnabled(), wait)
    await user.click(within(dialog).getByRole('button', { name: 'I agree and continue' }))
    expect(await within(region).findByText('Your essay is being evaluated. This page updates by itself.', undefined, wait)).toBeInTheDocument()
    expect(order).toEqual(['consent', 'evaluate:vi'])
    expect(server.calls.find((c) => c.path.endsWith('/ai-consent') && c.method === 'POST')?.body).toEqual({ version: 'v1' })
  })

  it('does not ask again once the consent exists', async () => {
    const user = userEvent.setup()
    boot([task()], { [REQ]: { status: 202, body: { data: task({ status: 'PENDING', can_request: false }) } } }, { required: false })
    await user.click(await within(await section()).findByRole('button', { name: 'Get AI estimate' }))
    expect(await screen.findByText('Your essay is being evaluated. This page updates by itself.', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('offers no AI request in a Part Test and explains why', async () => {
    boot([task({ can_request: false, unavailable_reason: 'ai_not_allowed_in_part_test' })], {}, { mode: 'PART_TEST' })
    const region = await section()
    expect(within(region).getByText('AI feedback is not available for a Part Test.')).toBeInTheDocument()
    expect(within(region).queryByRole('button', { name: 'Get AI estimate' })).toBeNull()
  })

  it.each([
    ['ai_user_limit_reached', 429, 'You have used all your AI evaluations for this month.'],
    ['ai_capacity_reached', 503, 'AI evaluation is at capacity right now. Please try again later.'],
    ['ai_unavailable', 409, 'AI feedback is not available right now.'],
    ['ai_consent_required', 409, 'We need your consent before your essay can be evaluated. Please try again and agree to the notice.'],
  ])('explains the refusal %s', async (reason, status, text) => {
    const user = userEvent.setup()
    boot([task()], { [REQ]: { status, body: { message: 'no', code: 'conflict', reason } } }, { required: false })
    await user.click(await within(await section()).findByRole('button', { name: 'Get AI estimate' }))
    expect(await screen.findByText(text, undefined, wait)).toBeInTheDocument()
  })
})

describe('Writing results: pending and failed', () => {
  it('shows the pending state as a status message', async () => {
    boot([task({ status: 'PROCESSING', can_request: false })])
    expect(await within(await section()).findByRole('status')).toHaveTextContent('Your essay is being evaluated')
  })

  it('shows a failed evaluation with the server message and a retry that calls the retry endpoint', async () => {
    const user = userEvent.setup()
    const failed = task({
      status: 'FAILED',
      can_request: false,
      can_retry: true,
      estimate: { label: 'ESTIMATE', status: 'FAILED', error_code: 'provider_timeout', message: 'The AI service took too long.', band: null, criteria: null, feedback: null, feedback_language: null, evaluated_at: null },
    })
    const server = boot([failed], {
      'POST /api/v1/attempts/WATT1/writing/WQ2/evaluation/retry': { status: 202, body: { data: task({ status: 'PENDING', can_request: false }) } },
    }, { required: false })
    const region = await section()
    expect(within(region).getByText('The AI service took too long.')).toBeInTheDocument()
    await user.click(within(region).getByRole('button', { name: 'Try again' }))
    expect(await within(region).findByText('Your essay is being evaluated. This page updates by itself.', undefined, wait)).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'POST' && c.path.endsWith('/evaluation/retry'))).toBe(true)
  })
})
