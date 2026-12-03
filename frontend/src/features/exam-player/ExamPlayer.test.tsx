import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { DEADLINE, makeAttempt, NOW, PRACTICE_CONFIG, saveOk } from './examFixtures'

const wait = { timeout: 10_000 }
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const grant = (id: string, over: Record<string, unknown> = {}) => ({
  body: { data: { url: `/api/v1/attempts/ATT1/media/${id}/stream?expires=1&signature=s`, expires_at: DEADLINE, replay_allowed: false, pausable: false, ...over } },
})
const bodyOf = (init: RequestInit | undefined) => JSON.parse(String(init?.body)) as Record<string, unknown>

interface Boot {
  attempt?: ReturnType<typeof makeAttempt>
  put?: ServerReply
  extra?: Record<string, ServerReply>
}

/** Mounts the real router at the player route with the usual endpoints answered. */
function boot({ attempt = makeAttempt(), put, extra = {} }: Boot = {}) {
  const saved: { answers: { question_id: string; client_seq: number; value?: string | null; flagged?: boolean }[]; client_id: string }[] = []
  const server = mockServer({
    ...me,
    'POST /api/v1/attempts/ATT1/resume': { body: { data: attempt } },
    'PUT /api/v1/attempts/ATT1/answers':
      put ??
      ((_url, init) => {
        const body = bodyOf(init) as { answers: { question_id: string; client_seq: number }[]; client_id: string }
        saved.push(body as never)
        return { body: saveOk(body.answers) }
      }),
    'POST /api/v1/attempts/ATT1/media/AUD1/grant': grant('AUD1'),
    'POST /api/v1/attempts/ATT1/media/AUD2/grant': grant('AUD2'),
    'POST /api/v1/attempts/ATT1/media/IMG1/grant': grant('IMG1', { replay_allowed: true }),
    ...extra,
  })
  const utils = renderApp('/exam/attempts/ATT1')
  const flat = () => saved.flatMap((b) => b.answers)
  return { server, saved, flat, ...utils }
}

/** The first single-choice question (the second one has the same option labels). */
const q1 = (label: string) => within(screen.getByRole('group', { name: 'Where do they meet?' })).getByRole('radio', { name: label })
const openPart2 = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: /^Part 2: \d+ of 1/ }))
/** Matching and map labelling: pick a chip, then the gap (the pointer-free path). */
const place = async (user: ReturnType<typeof userEvent.setup>, gapName: string, chipName: string) => {
  const board = screen.getByRole('button', { name: gapName }).closest('.xp-match') as HTMLElement
  await user.click(within(board).getByRole('button', { name: chipName }))
  await user.click(screen.getByRole('button', { name: gapName }))
}
/** The Options panel behind the header's menu button. */
const openOptions = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Options' }))
const ready = () => screen.findByRole('heading', { level: 2, name: 'Questions 1–2' }, wait)

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1280)
  resetThrottlesForTests()
  window.sessionStorage.clear()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})
afterEach(() => {
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('exam player shell', () => {
  it('renders a chrome-free full-viewport exam with landmarks, skip links and the server-derived timer', async () => {
    boot()
    await ready()
    // No public site chrome.
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull()
    // The only footer is the exam's own (navigator and actions), not the site footer.
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1)
    expect(within(screen.getByRole('contentinfo')).getByRole('navigation', { name: 'Questions' })).toBeInTheDocument()
    // The header has no exam title and no visible name; the name is only the tooltip and the screen-reader text.
    expect(screen.getByRole('banner')).not.toHaveTextContent('Listening Test 1')
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Questions' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Skip to questions' })).toHaveAttribute('href', '#xp-questions')
    expect(screen.getByRole('link', { name: 'Skip to question navigator' })).toHaveAttribute('href', '#xp-navigator')
    expect(screen.getByRole('region', { name: 'Questions' })).toHaveAttribute('tabindex', '0')
    // Counted against deadline - server_now (30 minutes), whatever the browser clock says.
    expect(screen.getByRole('timer')).toHaveTextContent(/^(30:00|29:5\d)/)
    expect(screen.getByRole('button', { name: /Time remaining: (30:00|29:5\d)/ })).toBeInTheDocument()
    // Authored content is English whatever the UI language is.
    expect(screen.getByText('Instruction G1').closest('[lang]')).toHaveAttribute('lang', 'en')
    // Save status and connection are shown, quiet by default.
    expect(screen.getByRole('img', { name: 'Saved' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Online' })).toBeInTheDocument()
  })

  it('has two empty live regions from the first render and does not announce the clock', async () => {
    boot()
    await ready()
    const polite = document.querySelector('[aria-live="polite"]')
    const assertive = document.querySelector('[aria-live="assertive"]')
    expect(polite).toHaveTextContent('')
    expect(assertive).toHaveTextContent('')
    expect(screen.getByRole('timer')).toHaveAttribute('aria-live', 'off')
  })

  it('shows the instructions-free states: loading failure with retry and a missing attempt', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...me, 'POST /api/v1/attempts/ATT1/resume': { status: 503, body: { message: 'down', code: 'server_error' } } })
    renderApp('/exam/attempts/ATT1')
    expect(await screen.findByText('We could not open this exam', undefined, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/attempts/ATT1/resume')).toBe(2), wait)
  })

  it('shows not found for an attempt that is not the learner\'s', async () => {
    mockServer({ ...me, 'POST /api/v1/attempts/ATT1/resume': { status: 404, body: { message: 'x', code: 'not_found' } } })
    renderApp('/exam/attempts/ATT1')
    expect(await screen.findByText('This attempt does not exist or is not yours.', undefined, wait)).toBeInTheDocument()
  })

  it('shows the outcome instead of the exam when the attempt already ended', async () => {
    boot({ attempt: makeAttempt({ status: 'SUBMITTED', content: null, submitted_at: NOW }) })
    expect(await screen.findByRole('heading', { name: 'Your answers were submitted' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View result' })).toHaveAttribute('href', '/dashboard/attempts/ATT1/result')
    expect(screen.queryByRole('navigation', { name: 'Questions' })).toBeNull()
  })

  it('shows the expired outcome for an attempt the server already ended on time', async () => {
    boot({ attempt: makeAttempt({ status: 'EXPIRED', content: null, expired_at: DEADLINE }) })
    expect(await screen.findByRole('heading', { name: 'Time is up' }, wait)).toBeInTheDocument()
  })
})

describe('answer components and autosave', () => {
  it('saves each Listening answer family through the batch endpoint with a client id and per-question seq', async () => {
    const user = userEvent.setup()
    const { flat, saved } = boot()
    // The newest saved value of a question (an earlier batch may hold a half-typed one on a slow machine).
    const lastValue = (id: string) => [...flat()].reverse().find((a) => a.question_id === id)?.value
    await ready()

    // Single choice (radio group named by the question text).
    await user.click(q1('A. Library'))
    // Multiple answers: ticking fills slots in order; the rest are disabled once 2 are ticked.
    const multi = screen.getByRole('group', { name: 'Which TWO things are mentioned?' })
    await user.click(within(multi).getByRole('checkbox', { name: 'A. Library' }))
    await user.click(within(multi).getByRole('checkbox', { name: 'C. Gym' }))
    expect(within(multi).getByRole('checkbox', { name: 'B. Cafe' })).toBeDisabled()
    // Matching: pick a chip from the list, then its gap.
    expect(screen.getAllByRole('list', { name: 'Options' }).length).toBeGreaterThan(0)
    await place(user, 'Question 5, empty', 'B. Cafe')
    // Form completion: inline gap inputs inside the template, trimmed on blur.
    const name = screen.getByLabelText('Question 6')
    await user.type(name, '  Ann Lee ')
    await user.tab()
    expect(name).toHaveValue('Ann Lee')
    expect(screen.getByLabelText('Question 7')).toBeInTheDocument()
    // Map labelling: the image comes through a media grant and the answer is a chip in a gap.
    await waitFor(() => expect(screen.getByRole('img', { name: 'Group G5' })).toHaveAttribute('src', expect.stringContaining('/media/IMG1/stream')), wait)
    await place(user, 'Question 8, empty', 'C. Gym')

    await waitFor(() => expect(flat().length).toBeGreaterThanOrEqual(6), wait)
    await user.click(screen.getByRole('button', { name: 'Review' })) // forces a flush path too
    const byQuestion = new Map(flat().map((a) => [a.question_id, a]))
    expect(byQuestion.get('Q1')?.value).toBe('A')
    expect(byQuestion.get('Q3')?.value).toBe('A')
    expect(byQuestion.get('Q4')?.value).toBe('C')
    expect(byQuestion.get('Q5')?.value).toBe('B')
    await waitFor(() => expect(lastValue('Q6')).toBe('Ann Lee'), wait)
    await waitFor(() => expect(lastValue('Q8')).toBe('C'), wait)
    expect(saved.every((b) => typeof b.client_id === 'string' && b.client_id.length >= 8)).toBe(true)
    expect(flat().every((a) => a.client_seq >= 1)).toBe(true)
  })

  it('keeps typed values when moving between questions and parts', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await user.type(screen.getByLabelText('Question 6'), 'Ann')
    await openPart2(user)
    await user.click(screen.getByRole('button', { name: /^Question 9,/ }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Question 9' }, wait)).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'What is the speaker studying?' }), 'Law')
    await user.click(screen.getByRole('button', { name: 'Previous' }))
    expect(await screen.findByLabelText('Question 6')).toHaveValue('Ann')
    await openPart2(user) // Part 2 is collapsed again while the current question is in Part 1
    expect(await screen.findByRole('textbox', { name: 'What is the speaker studying?' })).toHaveValue('Law')
  })

  it('restores saved answers and the position after a refresh and says so', async () => {
    boot({
      attempt: makeAttempt({
        answers: [
          { question_id: 'Q1', value: 'B', client_seq: 4, flagged: false },
          { question_id: 'Q6', value: 'Ann', client_seq: 2, flagged: true },
        ],
        last_position: { question_id: 'Q6', number: 6, part: 1 },
      }),
    })
    await ready()
    expect(screen.getByText('We restored your answers.')).toBeInTheDocument()
    expect(q1('B. Cafe')).toBeChecked()
    expect(screen.getByLabelText('Question 6')).toHaveValue('Ann')
    expect(screen.getByRole('button', { name: 'Question 6, current, flagged for review, answered' })).toBeInTheDocument()
    expect(screen.getByText('2 of 9 answered')).toBeInTheDocument()
  })

  it('continues the sequence above the stored client_seq after a reload', async () => {
    const user = userEvent.setup()
    const { flat } = boot({ attempt: makeAttempt({ answers: [{ question_id: 'Q1', value: 'B', client_seq: 4, flagged: false }] }) })
    await ready()
    await user.click(q1('C. Gym'))
    await waitFor(() => expect(flat().find((a) => a.question_id === 'Q1')?.client_seq).toBe(5), wait)
  })

  it('shows a failed save as not saved - retrying and recovers without losing the answer', async () => {
    const user = userEvent.setup()
    let calls = 0
    boot({
      put: (_u, init) => {
        calls++
        const body = bodyOf(init) as { answers: { question_id: string; client_seq: number }[] }
        return calls === 1 ? { status: 503, body: { message: 'down', code: 'server_error' } } : { body: saveOk(body.answers) }
      },
    })
    await ready()
    await user.click(q1('A. Library'))
    expect(await screen.findByRole('img', { name: 'Not saved - retrying' }, wait)).toBeInTheDocument()
    // The retry waits the first backoff step (1 s) after the 500 ms batch interval of the fixture config.
    await waitFor(() => expect(screen.getByRole('img', { name: 'Saved' })).toBeInTheDocument(), { timeout: 4000 })
    expect(calls).toBe(2)
  })

  it('blocks writing and offers to continue here when another window took over (409 attempt_taken_over)', async () => {
    const user = userEvent.setup()
    let first = true
    const { server } = boot({
      put: (_u, init) => {
        if (first) {
          first = false
          return { status: 409, body: { message: 'x', code: 'conflict', reason: 'attempt_taken_over' } }
        }
        return { body: saveOk((bodyOf(init) as { answers: { question_id: string; client_seq: number }[] }).answers) }
      },
    })
    await ready()
    await user.click(q1('A. Library'))
    const dialog = await screen.findByRole('alertdialog', { name: 'This exam is open in another window' }, wait)
    expect(q1('B. Cafe')).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: 'Use this window' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/attempts/ATT1/resume')).toBeGreaterThanOrEqual(2), wait)
    await waitFor(() => expect(screen.queryByRole('alertdialog', { name: 'This exam is open in another window' })).toBeNull(), wait)
  })

  it('shows the time-is-up dialog with a result link when a save is refused as expired (409 attempt_expired)', async () => {
    const user = userEvent.setup()
    boot({ put: { status: 409, body: { message: 'x', code: 'conflict', reason: 'attempt_expired' } } })
    await ready()
    await user.click(q1('A. Library'))
    const dialog = await screen.findByRole('alertdialog', { name: 'Time is up' }, wait)
    expect(within(dialog).getByRole('link', { name: 'View result' })).toHaveAttribute('href', '/dashboard/attempts/ATT1/result')
    expect(q1('B. Cafe')).toBeDisabled()
  })
})

describe('navigator and footer', () => {
  it('shows current, answered, unanswered and flagged states with accessible names and moves focus to the question', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    expect(screen.getByRole('button', { name: 'Question 1, current, not answered' })).toHaveAttribute('aria-current', 'true')
    await user.click(q1('A. Library'))
    expect(screen.getByRole('button', { name: 'Question 1, current, answered' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Flag for review' }))
    expect(screen.getByRole('button', { name: 'Remove flag' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Question 1, current, flagged for review, answered' })).toBeInTheDocument()
    // The matching gap of question 5 has a name that starts the same way, so look in the navigator.
    await user.click(within(screen.getByRole('navigation', { name: 'Questions' })).getByRole('button', { name: /^Question 5,/ }))
    expect(screen.getByRole('button', { name: 'Question 5, current, not answered' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('1 of 9 answered')).toBeInTheDocument()
  })

  it('moves between buttons with the arrow keys (roving focus)', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    const nav = screen.getByRole('navigation', { name: 'Questions' })
    const first = within(nav).getByRole('button', { name: /^Question 1,/ })
    first.focus()
    await user.keyboard('{ArrowRight}')
    expect(within(nav).getByRole('button', { name: /^Question 2,/ })).toHaveFocus()
    await user.keyboard('{End}')
    // Part 2 is collapsed, so the last visible button is question 8.
    expect(within(nav).getByRole('button', { name: /^Question 8,/ })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(first).toHaveFocus()
  })

  it('removes Flag when flagging is off and Previous when navigation is forward only (config flags, not mode names)', async () => {
    boot({
      attempt: makeAttempt({
        mode: 'PRACTICE',
        config: { ...PRACTICE_CONFIG, review: { flagging: false }, navigation: { order: 'forward_only', return_to_previous_section: false } },
        deadline_at: null,
      }),
    })
    await ready()
    expect(screen.queryByRole('button', { name: 'Flag for review' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Previous' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument()
    // No deadline: no timer zone.
    expect(screen.queryByRole('timer')).toBeNull()
  })

  it('offers Previous and Flag when the config allows them, disables Next on the last question and offers the review action', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await openPart2(user)
    await user.click(screen.getByRole('button', { name: /^Question 9,/ }))
    // The last question: Next stays but is disabled, and the footer's check button reads "Review and submit".
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Review and submit' })).toBeInTheDocument()
  })

  it('collapses the navigator into a bottom sheet on a phone', async () => {
    setViewport(400)
    const user = userEvent.setup()
    boot()
    await ready()
    expect(screen.queryByRole('navigation', { name: 'Questions' })).toBeNull()
    expect(screen.getByText('Question 1 of 9')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Questions' }))
    const sheet = await screen.findByRole('dialog', { name: 'Questions' })
    await user.click(within(sheet).getByRole('button', { name: /^Questions 3–4,/ }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Questions' })).toBeNull())
    expect(screen.getByText('Question 3 of 9')).toBeInTheDocument()
  })
})

const headerOf = () => document.querySelector('header.xp-header') as HTMLElement
/** The audio start overlay's Play button (the user gesture that starts the recording). */
const gatePlay = () => screen.getByRole('button', { name: 'Play' })

describe('audio controls follow the config', () => {
  it('Part Test: plays once from a grant, with no pause, no seek slider, no replay and no audio bar', async () => {
    const user = userEvent.setup()
    const { server } = boot()
    await ready()
    expect(screen.getByRole('dialog')).toHaveTextContent(/You will not be permitted to pause or rewind/)
    await user.click(gatePlay())
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled(), wait)
    expect(server.count('POST', '/api/v1/attempts/ATT1/media/AUD1/grant')).toBe(1)
    expect(server.calls.find((c) => c.path.endsWith('/media/AUD1/grant'))?.body).toMatchObject({ client_id: expect.any(String) })
    const audio = screen.getByLabelText('Audio for Part 1') as HTMLAudioElement
    expect(audio.getAttribute('src')).toContain('/api/v1/attempts/ATT1/media/AUD1/stream?expires=1&signature=s')
    expect(await within(headerOf()).findByText('Audio is playing')).toBeInTheDocument()
    // The recording has no bar: no pause, no seek slider, no progress bar, no volume slider.
    expect(screen.queryByRole('button', { name: /Pause/ })).toBeNull()
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(within(headerOf()).queryByRole('button', { name: /Audio is/ })).toBeNull()
    fireEvent.ended(audio)
    expect(await within(headerOf()).findByText('Audio has ended')).toBeInTheDocument()
    expect(within(headerOf()).queryByRole('button', { name: /Audio has ended/ })).toBeNull()
  })

  it('Part Test: a refused second grant (audio_already_played) is shown calmly and the questions stay usable', async () => {
    const user = userEvent.setup()
    boot({ extra: { 'POST /api/v1/attempts/ATT1/media/AUD1/grant': { status: 409, body: { message: 'x', code: 'conflict', reason: 'audio_already_played' } } } })
    await ready()
    await user.click(gatePlay())
    expect(await screen.findByText('The audio for this part was already played in this attempt and cannot be played again. You can continue with the questions.', undefined, wait)).toBeInTheDocument()
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Play audio/ })).toBeNull()
    expect(q1('A. Library')).toBeEnabled()
  })

  it('Practice: the header audio line pauses, resumes and replays; there is still no seek slider', async () => {
    const user = userEvent.setup()
    const { server } = boot({ attempt: makeAttempt({ mode: 'PRACTICE', config: PRACTICE_CONFIG, deadline_at: null }) })
    await ready()
    expect(screen.queryByText(/not be permitted to pause/)).toBeNull()
    await user.click(gatePlay())
    const audio = screen.getByLabelText('Audio for Part 1') as HTMLAudioElement
    await within(headerOf()).findByRole('button', { name: /Audio is playing.*Pause/ }, wait)
    fireEvent.loadedMetadata(audio)
    expect(screen.queryByRole('slider')).toBeNull()
    await user.click(within(headerOf()).getByRole('button', { name: /Pause/ }))
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled()
    expect(within(headerOf()).getByRole('button', { name: /Audio is paused.*Resume/ })).toBeInTheDocument()
    await user.click(within(headerOf()).getByRole('button', { name: /Resume/ }))
    fireEvent.ended(audio)
    await user.click(await within(headerOf()).findByRole('button', { name: /Audio has ended.*Play again/ }))
    await waitFor(() => expect(server.count('POST', '/api/v1/attempts/ATT1/media/AUD1/grant')).toBe(2), wait)
  })

  it('keeps each part\'s audio separate: moving to Part 2 uses its own player', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    const part1 = screen.getByLabelText('Audio for Part 1')
    const part2 = screen.getByLabelText('Audio for Part 2')
    expect(part1.closest('[hidden]')).toBeNull()
    expect(part2.closest('[hidden]')).not.toBeNull()
    await openPart2(user)
    await screen.findByRole('heading', { level: 2, name: 'Question 9' }, wait)
    expect(part1.closest('[hidden]')).not.toBeNull()
    expect(part2.closest('[hidden]')).toBeNull()
  })
})

describe('audio start overlay, header and footer bar', () => {
  it('covers the page with the audio sentence for this attempt, focuses Play and keeps the focus inside', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    const gate = await screen.findByRole('dialog', { name: /You will be listening to an audio clip/ })
    expect(within(gate).getByText(/You will not be permitted to pause or rewind/)).toBeInTheDocument()
    expect(within(gate).getByText('To continue, click Play.')).toBeInTheDocument()
    const play = within(gate).getByRole('button', { name: 'Play' })
    expect(play).toHaveFocus()
    await user.tab()
    expect(play).toHaveFocus()
    await user.tab({ shift: true })
    expect(play).toHaveFocus()
  })

  it('words the overlay from the audio flags (a Practice recording can be paused and replayed)', async () => {
    boot({ attempt: makeAttempt({ mode: 'PRACTICE', config: PRACTICE_CONFIG, deadline_at: null }) })
    await ready()
    const gate = await screen.findByRole('dialog', { name: /You will be listening to an audio clip/ })
    expect(within(gate).getByText(/You can pause and replay it/)).toBeInTheDocument()
  })

  it('starts the audio from the overlay with one grant and then goes away for good', async () => {
    const user = userEvent.setup()
    const { server } = boot()
    await ready()
    await user.click(await screen.findByRole('button', { name: 'Play' }))
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled(), wait)
    expect(server.count('POST', '/api/v1/attempts/ATT1/media/AUD1/grant')).toBe(1)
    await waitFor(() => expect(screen.queryByText('To continue, click Play.')).toBeNull())
    expect(q1('A. Library')).toBeEnabled()
  })

  it('shows the test taker and the audio status in the header', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    const header = document.querySelector('header.xp-header') as HTMLElement
    expect(within(header).getByText('Test taker ID')).toBeInTheDocument()
    expect(within(header).queryByText('Ann Lee')).toBeNull()
    expect(within(header).getByText('Test taker ID').closest('[title]')).toHaveAttribute('title', 'Ann Lee')
    expect(header).toHaveTextContent(': Ann Lee')
    expect(within(header).getByText('Audio not started')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Play' }))
    expect(await within(header).findByText('Audio is playing', undefined, wait)).toBeInTheDocument()
    fireEvent.ended(screen.getByLabelText('Audio for Part 1'))
    expect(await within(header).findByText('Audio has ended')).toBeInTheDocument()
  })

  it('shows the current part with its dashes and the others as one button that jumps there', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    const nav = screen.getByRole('navigation', { name: 'Questions' })
    // One segment over the label and one dash per cell (the choose-TWO pair is one cell).
    expect(nav.querySelectorAll('.xp-nav__seg')).toHaveLength(8)
    const jump = within(nav).getByRole('button', { name: 'Part 2: 0 of 1' })
    expect(jump).toHaveTextContent('Part 2')
    expect(jump).toHaveTextContent('0 of 1')
    await user.click(jump)
    expect(await screen.findByRole('heading', { level: 2, name: 'Question 9' }, wait)).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: 'Part 1: 0 of 8' })).toBeInTheDocument()
  })

  it('merges a choose-TWO group into one footer button for its range', async () => {
    boot()
    await ready()
    const nav = screen.getByRole('navigation', { name: 'Questions' })
    expect(within(nav).getByRole('button', { name: 'Questions 3–4, not answered' })).toBeInTheDocument()
    expect(within(nav).queryByRole('button', { name: /^Question 4,/ })).toBeNull()
  })

  it('has floating Previous and Next buttons and a review button at the end of the footer', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('button', { name: /^Question 2, current/ })).toHaveAttribute('aria-current', 'true')
    await user.click(screen.getByRole('button', { name: 'Review' }))
    expect(await screen.findByRole('heading', { name: 'Review your answers' }, wait)).toBeInTheDocument()
  })

  const allOfPart1 = [
    { question_id: 'Q1', value: 'A', client_seq: 1, flagged: false },
    { question_id: 'Q2', value: 'A', client_seq: 2, flagged: false },
    { question_id: 'Q3', value: 'A', client_seq: 3, flagged: false },
    { question_id: 'Q4', value: 'C', client_seq: 4, flagged: false },
    { question_id: 'Q5', value: 'B', client_seq: 5, flagged: false },
    { question_id: 'Q6', value: 'Ann', client_seq: 6, flagged: false },
    { question_id: 'Q7', value: '0123', client_seq: 7, flagged: false },
    { question_id: 'Q8', value: 'C', client_seq: 8, flagged: false },
  ]

  it('draws the progress line over the open part: one segment for the label and one dash per question, green where answered', async () => {
    boot({ attempt: makeAttempt({ answers: allOfPart1.slice(0, 3), last_position: { question_id: 'Q1', number: 1, part: 1 } }) })
    await ready()
    const nav = screen.getByRole('navigation', { name: 'Questions' })
    // Seven cells in Part 1 (the choose-TWO pair is one) plus the label segment.
    expect(nav.querySelectorAll('.xp-nav__seg')).toHaveLength(8)
    // Q1, Q2 and one pick of the pair: the label is not green, Q1 and Q2 are, the pair (one of two picks) is not.
    const done = Array.from(nav.querySelectorAll('.xp-nav__seg')).map((s) => s.classList.contains('is-done'))
    expect(done).toEqual([false, true, true, false, false, false, false, false])
    expect(nav.querySelector('.xp-nav__tick')).toBeNull()
  })

  it('a finished part gets a tick and a green label segment; collapsed it is one green segment without the count', async () => {
    const user = userEvent.setup()
    boot({ attempt: makeAttempt({ answers: allOfPart1, last_position: { question_id: 'Q1', number: 1, part: 1 } }) })
    await ready()
    const nav = screen.getByRole('navigation', { name: 'Questions' })
    expect(nav.querySelector('.xp-nav__label .xp-nav__tick')).not.toBeNull()
    expect(nav.querySelectorAll('.xp-nav__seg.is-done')).toHaveLength(8)
    await openPart2(user)
    await screen.findByRole('heading', { level: 2, name: 'Question 9' }, wait)
    const collapsed = within(nav).getByRole('button', { name: 'Part 1: 8 of 8' })
    expect(collapsed.querySelector('.xp-nav__tick')).not.toBeNull()
    expect(collapsed).not.toHaveTextContent('of')
    expect(collapsed.closest('li')?.querySelector('.xp-nav__seg.is-done')).not.toBeNull()
  })

  it('an unfinished collapsed part has no line and still shows its count', async () => {
    boot()
    await ready()
    const nav = screen.getByRole('navigation', { name: 'Questions' })
    const other = within(nav).getByRole('button', { name: 'Part 2: 0 of 1' })
    expect(other).toHaveTextContent('0 of 1')
    expect(other.closest('li')?.querySelector('.xp-nav__seg')).toBeNull()
    expect(other.querySelector('.xp-nav__tick')).toBeNull()
  })
})

describe('submission workflow', () => {
  it('reviews counts, confirms and submits once even on a double click, attaching queued answers', async () => {
    const user = userEvent.setup()
    let submits = 0
    const { server } = boot({
      extra: {
        'POST /api/v1/attempts/ATT1/submit': () => {
          submits++
          return {
            body: {
              data: {
                attempt: { id: 'ATT1', mode: 'PART_TEST', status: 'SUBMITTED', started_at: NOW, submitted_at: NOW, expired_at: null, time_taken_seconds: 60, exam: {} },
                score: null,
                band: null,
                review: null,
              },
            },
          }
        },
      },
    })
    await ready()
    await user.click(q1('A. Library'))
    await user.click(screen.getByRole('button', { name: 'Flag for review' }))
    await user.click(screen.getByRole('button', { name: 'Review' }))

    const summary = await screen.findByRole('heading', { level: 2, name: 'Review your answers' })
    expect(summary).toHaveFocus()
    const counts = summary.closest('section')!
    const readCount = (label: string) => within(counts).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent
    expect([readCount('Total'), readCount('Answered'), readCount('Not answered'), readCount('Flagged')]).toEqual(['9', '1', '8', '1'])
    expect(screen.getByText('You have 8 unanswered questions. You cannot change answers after submitting.')).toBeInTheDocument()
    // Filter by status.
    await user.click(screen.getByRole('radio', { name: 'Flagged' }))
    expect(within(counts).getAllByRole('button', { name: /^Question \d/ })).toHaveLength(1)
    await user.click(screen.getByRole('radio', { name: 'All' }))

    await user.click(screen.getByRole('button', { name: 'Submit' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Submit your answers?' })
    expect(within(dialog).getByText('1 answered, 8 not answered, 1 flagged.')).toBeInTheDocument()
    expect(within(dialog).getByText('After submitting you cannot change your answers.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()

    const confirm = within(dialog).getByRole('button', { name: 'Submit' })
    await user.dblClick(confirm)
    expect(await screen.findByRole('heading', { name: 'Your answers were submitted' }, wait)).toBeInTheDocument()
    expect(submits).toBe(1)
    expect(server.count('POST', '/api/v1/attempts/ATT1/submit')).toBe(1)
    const body = server.calls.find((c) => c.path.endsWith('/submit'))?.body as { client_id: string; answers?: unknown[] }
    expect(body.client_id).toEqual(expect.any(String))
    // No way back into the exam.
    expect(screen.queryByRole('navigation', { name: 'Questions' })).toBeNull()
    expect(screen.getByRole('link', { name: 'View result' })).toHaveAttribute('href', '/dashboard/attempts/ATT1/result')
  })

  it('cancelling the confirmation keeps the summary; returning goes back to the questions', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Submit' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(screen.getByRole('heading', { level: 2, name: 'Review your answers' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Return to questions' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Questions 1–2' })).toBeInTheDocument()
  })

  it('keeps the answers and offers a retry when the submit fails', async () => {
    const user = userEvent.setup()
    let attempts = 0
    boot({
      extra: {
        'POST /api/v1/attempts/ATT1/submit': () => {
          attempts++
          return attempts === 1
            ? { status: 500, body: { message: 'boom', code: 'server_error' } }
            : { body: { data: { attempt: { id: 'ATT1', mode: 'PART_TEST', status: 'SUBMITTED', started_at: NOW, submitted_at: NOW, expired_at: null, time_taken_seconds: 1, exam: {} }, score: null, band: null, review: null } } }
        },
      },
    })
    await ready()
    await user.click(q1('A. Library'))
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Submit' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Submit' }))
    expect(await screen.findByText('We could not submit your answers. Your answers are kept. Try again.', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('1 of 9 answered')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    const again = await screen.findByRole('alertdialog')
    await user.click(within(again).getByRole('button', { name: 'Submit' }))
    expect(await screen.findByRole('heading', { name: 'Your answers were submitted' }, wait)).toBeInTheDocument()
  })
})

describe('exit and help', () => {
  it('asks before leaving; the copy follows the deadline, not the mode', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await openOptions(user)
    await user.click(await screen.findByRole('button', { name: 'Exit' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave the exam?' })
    expect(within(dialog).getByText(/The timer keeps running/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Stay' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('lists the rules of this attempt from its config in the help dialog', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await openOptions(user)
    await user.click(await screen.findByRole('button', { name: 'Help and rules' }))
    const dialog = await screen.findByRole('dialog', { name: 'Help and rules' })
    expect(within(dialog).getByText('Each recording plays once. You cannot pause, rewind or replay it.')).toBeInTheDocument()
    expect(within(dialog).getByText('Answered')).toBeInTheDocument()
  })

  it('opens the Options panel from the header menu button, with the submission shortcut, contrast, text size, theme and language', async () => {
    setViewport(800)
    const user = userEvent.setup()
    boot()
    await ready()
    await openOptions(user)
    const dialog = await screen.findByRole('dialog', { name: 'Options' })
    expect(within(dialog).getByRole('button', { name: 'Go to submission page' })).toBeInTheDocument()
    for (const name of ['Contrast', 'Text size', 'Theme', 'Language', 'Help and rules', 'Exit']) {
      expect(within(dialog).getByRole('button', { name })).toBeInTheDocument()
    }
    await user.click(within(dialog).getByRole('button', { name: 'Language' }))
    const sub = await screen.findByRole('dialog', { name: 'Language' })
    expect(within(sub).getByRole('radio', { name: 'Tiếng Việt' })).toBeInTheDocument()
    await user.click(within(sub).getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('dialog', { name: 'Options' })).toBeInTheDocument()
  })

  it('the submission shortcut closes the panel and opens the review', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await openOptions(user)
    await user.click(await screen.findByRole('button', { name: 'Go to submission page' }))
    expect(await screen.findByRole('heading', { name: 'Review your answers' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull()
  })

  it('applies contrast and text size to the player only, keeps them on this device and restores them next time', async () => {
    const user = userEvent.setup()
    window.localStorage.removeItem('ielts.exam.display')
    const first = boot()
    await ready()
    const layout = () => document.querySelector('.xp-layout') as HTMLElement
    expect(layout()).toHaveAttribute('data-contrast', 'default')
    expect(layout()).toHaveAttribute('data-text-size', 'regular')

    await openOptions(user)
    await user.click(await screen.findByRole('button', { name: 'Contrast' }))
    const contrast = await screen.findByRole('dialog', { name: 'Contrast' })
    expect(within(contrast).getByRole('radio', { name: 'Black on white' })).toBeChecked()
    await user.click(within(contrast).getByRole('radio', { name: 'Yellow on black' }))
    expect(layout()).toHaveAttribute('data-contrast', 'yellowOnBlack')
    await user.click(within(contrast).getByRole('button', { name: 'Back' }))
    await user.click(await screen.findByRole('button', { name: 'Text size' }))
    const size = await screen.findByRole('dialog', { name: 'Text size' })
    await user.click(within(size).getByRole('radio', { name: 'Large' }))
    expect(layout()).toHaveAttribute('data-text-size', 'large')

    // The site theme is not touched, and nothing is sent to the server.
    expect(document.documentElement).not.toHaveAttribute('data-contrast')
    expect(JSON.parse(window.localStorage.getItem('ielts.exam.display') ?? '{}')).toEqual({ contrast: 'yellowOnBlack', textSize: 'large' })
    expect(first.server.calls.filter((c) => /display|contrast/i.test(JSON.stringify(c.body ?? '')) && c.method !== 'GET').length).toBe(0)

    // A fresh mount reads the stored choice before the first paint.
    first.unmount()
    boot()
    await ready()
    expect(layout()).toHaveAttribute('data-contrast', 'yellowOnBlack')
    expect(layout()).toHaveAttribute('data-text-size', 'large')
    window.localStorage.removeItem('ielts.exam.display')
  })

  it('closes the Options panel with Escape and returns the focus to the menu button', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    const button = screen.getByRole('button', { name: 'Options' })
    await user.click(button)
    await screen.findByRole('dialog', { name: 'Options' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull())
    expect(button).toHaveFocus()
  })
})

describe('hardened backend contract', () => {
  const entitlement = { status: 403, body: { message: 'x', code: 'forbidden', reason: 'entitlement_required' } }

  it('shows the blocked state with a packages link when resuming is refused (403 entitlement_required)', async () => {
    mockServer({ ...me, 'POST /api/v1/attempts/ATT1/resume': entitlement })
    renderApp('/exam/attempts/ATT1')
    expect(await screen.findByText('Your package no longer covers this exam', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View packages' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('shows an abandoned attempt as closed, with no result link', async () => {
    boot({ attempt: makeAttempt({ status: 'ABANDONED', content: null }) })
    expect(await screen.findByRole('heading', { name: 'This attempt was closed' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'View result' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toBeInTheDocument()
  })

  it('looks up what happened when a save is refused as closed (409 attempt_closed) and shows the abandoned outcome', async () => {
    const user = userEvent.setup()
    boot({
      put: { status: 409, body: { message: 'x', code: 'conflict', reason: 'attempt_closed' } },
      extra: { 'GET /api/v1/attempts/ATT1': { body: { data: makeAttempt({ status: 'ABANDONED', content: null }) } } },
    })
    await ready()
    await user.click(q1('A. Library'))
    expect(await screen.findByRole('heading', { name: 'This attempt was closed' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'View result' })).toBeNull()
  })

  it('keeps autosave and submit working when the audio grant is refused after the package lapsed', async () => {
    const user = userEvent.setup()
    const { server, flat } = boot({
      attempt: makeAttempt({ mode: 'PRACTICE', config: PRACTICE_CONFIG, deadline_at: null }),
      extra: { 'POST /api/v1/attempts/ATT1/media/AUD1/grant': entitlement },
    })
    await ready()
    await user.click(gatePlay())
    expect(await screen.findByText(/no longer covers this exam, so the audio cannot be loaded/, undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View packages' })).toHaveAttribute('href', '/packages')
    await user.click(q1('A. Library'))
    await waitFor(() => expect(flat()).toHaveLength(1), wait)
    expect(server.count('PUT', '/api/v1/attempts/ATT1/answers')).toBe(1)
  })

  it('asks for a fresh grant on every replay of a Practice recording', async () => {
    const user = userEvent.setup()
    const { server } = boot({ attempt: makeAttempt({ mode: 'PRACTICE', config: PRACTICE_CONFIG, deadline_at: null }) })
    await ready()
    await user.click(gatePlay())
    const audio = screen.getByLabelText('Audio for Part 1') as HTMLAudioElement
    await within(headerOf()).findByRole('button', { name: /Pause/ }, wait)
    fireEvent.ended(audio)
    await user.click(await within(headerOf()).findByRole('button', { name: /Play again/ }))
    fireEvent.ended(audio)
    await user.click(await within(headerOf()).findByRole('button', { name: /Play again/ }))
    await waitFor(() => expect(server.count('POST', '/api/v1/attempts/ATT1/media/AUD1/grant')).toBe(3), wait)
  })
})

describe('end of time and the grace window', () => {
  const soon = new Date(Date.parse(NOW) + 1000).toISOString()
  const attemptAt = (over: Parameters<typeof makeAttempt>[0] = {}) => makeAttempt({ deadline_at: soon, server_now: soon, ...over })
  const expired = () => makeAttempt({ status: 'EXPIRED', content: null, expired_at: soon, deadline_at: soon, server_now: soon })

  it('stays locked while the server still says IN_PROGRESS at 00:00, then ends with the Time-is-up dialog', async () => {
    let polls = 0
    boot({
      attempt: makeAttempt({ deadline_at: soon }),
      extra: {
        'GET /api/v1/attempts/ATT1': () => {
          polls++
          return { body: { data: polls === 1 ? attemptAt() : expired() } }
        },
      },
    })
    await ready()
    await waitFor(() => expect(polls).toBe(1), wait)
    expect(await screen.findByText('Time is up. Finishing your attempt...')).toBeInTheDocument()
    expect(q1('A. Library')).toBeDisabled()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    const dialog = await screen.findByRole('alertdialog', { name: 'Time is up' }, wait)
    expect(within(dialog).getByRole('link', { name: 'View result' })).toHaveAttribute('href', '/dashboard/attempts/ATT1/result')
    expect(polls).toBe(2)
    expect(q1('B. Cafe')).toBeDisabled()
  })

  it('sends what is queued before asking, and keeps polling after a failed poll', async () => {
    let polls = 0
    const saved: { question_id: string; value?: string | null }[] = []
    boot({
      attempt: makeAttempt({ deadline_at: soon }),
      // The save answer carries the deadline too (it is the same one the attempt has).
      put: (_u, init) => {
        const answers = (bodyOf(init) as { answers: { question_id: string; client_seq: number; value?: string | null }[] }).answers
        saved.push(...answers)
        const { data } = saveOk(answers)
        return { body: { data: { ...data, deadline_at: soon } } }
      },
      extra: {
        'GET /api/v1/attempts/ATT1': () => {
          polls++
          return polls === 1 ? { status: 503, body: { message: 'down', code: 'server_error' } } : { body: { data: expired() } }
        },
      },
    })
    const user = userEvent.setup()
    await ready()
    await user.click(q1('A. Library'))
    await screen.findByRole('alertdialog', { name: 'Time is up' }, wait)
    expect(polls).toBe(2)
    expect(saved.some((a) => a.question_id === 'Q1' && a.value === 'A')).toBe(true)
  }, 15_000)

  it('unlocks only when the server itself reports a deadline that is still ahead (time extended)', async () => {
    let polls = 0
    boot({
      attempt: makeAttempt({ deadline_at: soon }),
      extra: {
        'GET /api/v1/attempts/ATT1': () => {
          polls++
          return { body: { data: attemptAt({ deadline_at: DEADLINE }) } }
        },
      },
    })
    await ready()
    await waitFor(() => expect(polls).toBe(1), wait)
    await waitFor(() => expect(q1('A. Library')).toBeEnabled(), wait)
    expect(screen.queryByText('Time is up. Finishing your attempt...')).toBeNull()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('a plain submit of an attempt whose time ended (200, EXPIRED) shows the Time-is-up outcome', async () => {
    const user = userEvent.setup()
    boot({
      extra: {
        'POST /api/v1/attempts/ATT1/submit': {
          body: { data: { attempt: { id: 'ATT1', mode: 'PART_TEST', status: 'EXPIRED', started_at: NOW, submitted_at: null, expired_at: NOW, time_taken_seconds: 60, exam: {} }, score: null, band: null, review: null } },
        },
      },
    })
    await ready()
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Submit' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Submit' }))
    expect(await screen.findByRole('alertdialog', { name: 'Time is up' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Your answers were submitted' })).toBeNull()
  })
})

describe('leaving the page and refused saves', () => {
  /** True when the page would ask "leave this page?". */
  const asksBeforeLeaving = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }
  const down = { status: 503, body: { message: 'down', code: 'server_error' } }
  const submitted = {
    body: { data: { attempt: { id: 'ATT1', mode: 'PART_TEST', status: 'SUBMITTED', started_at: NOW, submitted_at: NOW, expired_at: null, time_taken_seconds: 60, exam: {} }, score: null, band: null, review: null } },
  }

  it('asks while unsaved edits can still be saved, and not when everything is saved', async () => {
    const user = userEvent.setup()
    boot({ put: down })
    await ready()
    expect(asksBeforeLeaving()).toBe(false)
    await user.click(q1('A. Library'))
    expect(asksBeforeLeaving()).toBe(true)
  })

  it('does not ask once everything is saved', async () => {
    const user = userEvent.setup()
    const { flat } = boot()
    await ready()
    await user.click(q1('A. Library'))
    await waitFor(() => expect(asksBeforeLeaving()).toBe(false), wait)
    expect(flat().some((a) => a.question_id === 'Q1')).toBe(true)
  })

  it('does not ask after a confirmed submit, even if edits had not been saved when it was sent', async () => {
    const user = userEvent.setup()
    const { server } = boot({ put: down, extra: { 'POST /api/v1/attempts/ATT1/submit': submitted } })
    await ready()
    await user.click(q1('A. Library'))
    expect(asksBeforeLeaving()).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Submit' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Submit' }))
    expect(await screen.findByRole('heading', { name: 'Your answers were submitted' }, { timeout: 15_000 })).toBeInTheDocument()
    const body = server.calls.find((c) => c.path.endsWith('/submit'))?.body as { client_id: string; answers?: { question_id: string }[] }
    expect(body.client_id).toEqual(expect.any(String))
    expect(body.answers?.map((a) => a.question_id)).toEqual(['Q1'])
    expect(asksBeforeLeaving()).toBe(false)
  }, 25_000)

  it('does not ask when the exam ended (time is up)', async () => {
    const user = userEvent.setup()
    boot({ put: { status: 409, body: { message: 'x', code: 'conflict', reason: 'attempt_expired' } } })
    await ready()
    await user.click(q1('A. Library'))
    await screen.findByRole('alertdialog', { name: 'Time is up' }, wait)
    expect(asksBeforeLeaving()).toBe(false)
  })

  it('does not ask while the queue is blocked by a takeover', async () => {
    const user = userEvent.setup()
    boot({ put: { status: 409, body: { message: 'x', code: 'conflict', reason: 'attempt_taken_over' } } })
    await ready()
    await user.click(q1('A. Library'))
    await screen.findByRole('alertdialog', { name: 'This exam is open in another window' }, wait)
    expect(asksBeforeLeaving()).toBe(false)
  })

  // A 401 is the app-wide "session is gone" case (sign-in screen); the queue's own handling of it is in autosaveRefusals.test.ts.
  it.each([403, 404])('stops saving and says so on a %i instead of retrying forever', async (status) => {
    const user = userEvent.setup()
    let puts = 0
    boot({
      put: () => {
        puts++
        return { status, body: { message: 'no', code: 'forbidden' } }
      },
    })
    await ready()
    await user.click(q1('A. Library'))
    expect(await screen.findByText(/can no longer be saved from this page/, undefined, wait)).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(puts).toBe(1)
    expect(asksBeforeLeaving()).toBe(false)
  })
})

describe('media grants and window identity', () => {
  it('a grant refused as expired (409 attempt_expired) ends the attempt like a refused save', async () => {
    const user = userEvent.setup()
    boot({ extra: { 'POST /api/v1/attempts/ATT1/media/AUD1/grant': { status: 409, body: { message: 'x', code: 'conflict', reason: 'attempt_expired' } } } })
    await ready()
    await user.click(gatePlay())
    expect(await screen.findByRole('alertdialog', { name: 'Time is up' }, wait)).toBeInTheDocument()
  })

  it('a grant refused as closed (409 attempt_closed) looks up the attempt and shows it was closed', async () => {
    const user = userEvent.setup()
    boot({
      extra: {
        'POST /api/v1/attempts/ATT1/media/AUD1/grant': { status: 409, body: { message: 'x', code: 'conflict', reason: 'attempt_closed' } },
        'GET /api/v1/attempts/ATT1': { body: { data: makeAttempt({ status: 'ABANDONED', content: null }) } },
      },
    })
    await ready()
    await user.click(gatePlay())
    expect(await screen.findByRole('heading', { name: 'This attempt was closed' }, wait)).toBeInTheDocument()
  })

  it('shows a distinct message for a throttled grant (429) and lets the learner try again', async () => {
    const user = userEvent.setup()
    let calls = 0
    boot({
      extra: {
        'POST /api/v1/attempts/ATT1/media/AUD1/grant': () => {
          calls++
          return calls === 1 ? { status: 429, body: { message: 'slow', code: 'rate_limited' } } : grant('AUD1')
        },
      },
    })
    await ready()
    await user.click(gatePlay())
    expect(await screen.findByText(/Too many audio requests/, undefined, wait)).toBeInTheDocument()
    await user.click(within(headerOf()).getByRole('button', { name: /Play audio/ }))
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled(), wait)
    expect(calls).toBe(2)
  })

  it('shows a distinct message for a throttled image grant (429)', async () => {
    boot({ extra: { 'POST /api/v1/attempts/ATT1/media/IMG1/grant': { status: 429, body: { message: 'slow', code: 'rate_limited' } } } })
    await ready()
    expect(await screen.findByText('Too many requests. Wait a moment and try again.', undefined, wait)).toBeInTheDocument()
  })

  it('asks for a picture once per attempt: moving to another part and back does not spend the grant budget', async () => {
    const user = userEvent.setup()
    const { server } = boot()
    await ready()
    await waitFor(() => expect(screen.getByRole('img', { name: 'Group G5' })).toBeInTheDocument(), wait)
    expect(server.count('POST', '/api/v1/attempts/ATT1/media/IMG1/grant')).toBe(1)
    await openPart2(user)
    await user.click(screen.getByRole('button', { name: /^Question 9,/ }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Question 9' }, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Previous' }))
    await waitFor(() => expect(screen.getByRole('img', { name: 'Group G5' })).toBeInTheDocument(), wait)
    expect(server.count('POST', '/api/v1/attempts/ATT1/media/IMG1/grant')).toBe(1)
  })

  it('claims the attempt with a fresh in-memory window id, never one copied through sessionStorage ("Duplicate tab")', async () => {
    window.sessionStorage.setItem('ielts.exam.client_id', 'copied-from-the-other-tab')
    const { server } = boot()
    await ready()
    const sent = server.calls.find((c) => c.path.endsWith('/resume'))?.body as { client_id: string }
    expect(sent.client_id).toMatch(/^[A-Za-z0-9-]{8,36}$/)
    expect(sent.client_id).not.toBe('copied-from-the-other-tab')
    expect(window.sessionStorage.getItem('ielts.exam.client_id')).toBe('copied-from-the-other-tab')
  })

  it('limits every typed answer to the 500 characters the API accepts', async () => {
    boot()
    await ready()
    expect(screen.getByLabelText('Question 6')).toHaveAttribute('maxlength', '500')
  })
})

describe('package lapsed on an attempt that already has answers', () => {
  const lapsed = { status: 403, body: { message: 'x', code: 'forbidden', reason: 'entitlement_required' } }

  it('lets the learner submit what is saved with a plain submit (no answers, no client id) and shows the outcome', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...me,
      'POST /api/v1/attempts/ATT1/resume': lapsed,
      'POST /api/v1/attempts/ATT1/submit': {
        body: { data: { attempt: { id: 'ATT1', mode: 'PRACTICE', status: 'SUBMITTED', started_at: NOW, submitted_at: NOW, expired_at: null, time_taken_seconds: 60, exam: {} }, score: null, band: null, review: null } },
      },
    })
    renderApp('/exam/attempts/ATT1')
    expect(await screen.findByText('Your package no longer covers this exam', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View packages' })).toHaveAttribute('href', '/packages')
    await user.click(screen.getByRole('button', { name: 'Submit what I have' }))
    expect(await screen.findByRole('heading', { name: 'Your answers were submitted' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View result' })).toHaveAttribute('href', '/dashboard/attempts/ATT1/result')
    expect(server.calls.find((c) => c.path.endsWith('/submit'))?.body).toEqual({})
  })

  it('says so and allows another try when that submit fails', async () => {
    const user = userEvent.setup()
    mockServer({ ...me, 'POST /api/v1/attempts/ATT1/resume': lapsed, 'POST /api/v1/attempts/ATT1/submit': { status: 503, body: { message: 'down', code: 'server_error' } } })
    renderApp('/exam/attempts/ATT1')
    await user.click(await screen.findByRole('button', { name: 'Submit what I have' }, wait))
    expect(await screen.findByText('We could not submit your answers. Please try again.', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit what I have' })).toBeEnabled()
  })
})
