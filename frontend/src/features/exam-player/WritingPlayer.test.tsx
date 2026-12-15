import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeWritingAttempt, saveOk } from './examFixtures'

const wait = { timeout: 10_000 }
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const down = { status: 503, body: { message: 'down', code: 'server_error' } }
const bodyOf = (init: RequestInit | undefined) => JSON.parse(String(init?.body)) as { answers: { question_id: string; client_seq: number; value?: string | null }[] }

function boot({ attempt = makeWritingAttempt(), put }: { attempt?: ReturnType<typeof makeWritingAttempt>; put?: ServerReply } = {}) {
  const saved: { question_id: string; value?: string | null }[] = []
  mockServer({
    ...me,
    'POST /api/v1/attempts/WATT1/resume': { body: { data: attempt } },
    'PUT /api/v1/attempts/WATT1/answers':
      put ??
      ((_url, init) => {
        const body = bodyOf(init)
        saved.push(...body.answers)
        return { body: saveOk(body.answers) }
      }),
    'POST /api/v1/attempts/WATT1/media/WIMG1/grant': {
      body: { data: { url: '/api/v1/attempts/WATT1/media/WIMG1/stream?expires=1&signature=s', expires_at: '2026-12-03T11:00:00+00:00', replay_allowed: true, pausable: false } },
    },
  })
  renderApp('/exam/attempts/WATT1')
  return { saved }
}
const editor = () => screen.findByRole('textbox', { name: 'Your answer' }, wait)
const asksBeforeLeaving = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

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

describe('Writing workspace', () => {
  it('shows the prompt, the task image and a labelled plain-text editor with the minimum as guidance', async () => {
    boot()
    const box = await editor()
    expect(box.tagName).toBe('TEXTAREA')
    expect(screen.getByText('Summarise the chart below.')).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'Diagram or picture for this writing task' }, wait)).toBeInTheDocument()
    expect(document.querySelector('.xp-partbox')).toHaveTextContent(/^Part 1You should spend/)
    expect(screen.getByText('You should spend about 20 minutes on this task. Write at least 150 words.')).toBeInTheDocument()
    expect(screen.getByText('Words: 0')).toBeInTheDocument()
    expect(screen.getByText('Aim for at least 150 words. This is guidance only.')).toBeInTheDocument()
    expect(box).toHaveAccessibleDescription(/Words: 0/)
  })

  it('counts words live (whitespace rule), reports the minimum once reached and never blocks below it', async () => {
    const user = userEvent.setup()
    boot()
    const box = await editor()
    await user.click(box)
    await user.paste('one two\nthree')
    expect(screen.getByText('Words: 3')).toBeInTheDocument()
    expect(screen.getByText('Aim for at least 150 words. This is guidance only.')).toBeInTheDocument()
    await user.clear(box)
    await user.paste(Array.from({ length: 150 }, (_, i) => `w${i}`).join(' '))
    expect(screen.getByText('Words: 150')).toBeInTheDocument()
    expect(screen.getByText('You have reached the 150-word guidance.')).toBeInTheDocument()
  })

  it('autosaves the text and shows the save state in words', async () => {
    const user = userEvent.setup()
    const { saved } = boot()
    const box = await editor()
    const meta = box.closest('.xp-writing__editor') as HTMLElement
    expect(within(meta).getByText('Saved')).toBeInTheDocument()
    await user.click(box)
    await user.paste('Hello world')
    await waitFor(() => expect(saved.some((a) => a.question_id === 'WQ1' && a.value === 'Hello world')).toBe(true), wait)
    await waitFor(() => expect(within(meta).getByText('Saved')).toBeInTheDocument(), wait)
  })

  it('shows "Not saved - retrying" when the server is down, and asks before leaving with unsaved text', async () => {
    const user = userEvent.setup()
    boot({ put: down })
    const box = await editor()
    expect(asksBeforeLeaving()).toBe(false)
    await user.click(box)
    await user.paste('unsaved text')
    expect(asksBeforeLeaving()).toBe(true)
    expect(await screen.findByText(/^Not saved/, undefined, wait)).toBeInTheDocument()
  })

  it('restores the saved text after a refresh (it comes back from the server)', async () => {
    boot({ attempt: makeWritingAttempt({ answers: [{ question_id: 'WQ1', value: 'saved earlier on', client_seq: 3, flagged: false }] }) })
    const box = await editor()
    expect(box).toHaveValue('saved earlier on')
    expect(screen.getByText('Words: 3')).toBeInTheDocument()
  })

  it('shows the part box for each task and moves between Part 1 and Part 2 with the footer cells and the arrow buttons, keeping each text', async () => {
    const user = userEvent.setup()
    boot()
    const box = await editor()
    await user.click(box)
    await user.paste('task one text')
    expect(screen.getByText('You should spend about 20 minutes on this task. Write at least 150 words.')).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    const footer = screen.getByRole('navigation', { name: 'Questions' })
    const part1 = within(footer).getByRole('button', { name: 'Part 1: 1 of 1' })
    expect(part1).toHaveAttribute('aria-current', 'step')
    expect(within(footer).getByRole('button', { name: 'Part 2: 0 of 1' })).not.toHaveAttribute('aria-current')

    await user.click(within(footer).getByRole('button', { name: 'Part 2: 0 of 1' }))
    expect(screen.getByText('Both views should be discussed.').tagName).toBe('STRONG')
    expect(screen.getByText('Write about the following topic:')).toBeInTheDocument()
    expect(document.querySelectorAll('.xp-writing__prompt strong')).toHaveLength(2)
    expect(document.body).not.toHaveTextContent('**')
    expect(screen.getByText('You should spend about 45 minutes on this task. Write at least 250 words.')).toBeInTheDocument()
    expect(screen.getByText("Aim for at least 250 words. This is guidance only.")).toBeInTheDocument()
    expect(await editor()).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Previous' }))
    expect(await editor()).toHaveValue('task one text')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Both views should be discussed.').tagName).toBe('STRONG')
    expect(screen.getByText('Write about the following topic:')).toBeInTheDocument()
    expect(document.querySelectorAll('.xp-writing__prompt strong')).toHaveLength(2)
    expect(document.body).not.toHaveTextContent('**')
  })

  it('resizes the prompt and answer panes with the keyboard on the divider', async () => {
    const user = userEvent.setup()
    boot()
    await editor()
    const divider = screen.getByRole('separator', { name: 'Resize the task and answer panes' })
    const before = Number(divider.getAttribute('aria-valuenow'))
    divider.focus()
    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(Number(divider.getAttribute('aria-valuenow'))).toBeGreaterThan(before))
  })

  it('below the split width the prompt and the editor become two tabs', async () => {
    setViewport(600)
    const user = userEvent.setup()
    boot()
    const tabs = await screen.findByRole('tablist', { name: 'Task and answer' }, wait)
    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
    expect(within(tabs).getByRole('tab', { name: 'Task' })).toHaveAttribute('aria-selected', 'true')
    await user.click(within(tabs).getByRole('tab', { name: 'Your answer' }))
    expect(await editor()).toBeVisible()
  })
})
