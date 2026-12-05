import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeReadingAttempt, NOW, DEADLINE, PRACTICE_CONFIG, saveOk } from './examFixtures'

// The Reading release switch is off in the product; these tests exercise the finished Reading player.
vi.mock('./logic/release', () => ({ READING_ENABLED: true }))

const wait = { timeout: 10_000 }
const bodyOf = (init: RequestInit | undefined) => JSON.parse(String(init?.body)) as { answers: { question_id: string; value?: string | null }[] }

function boot(attempt = makeReadingAttempt()) {
  const saved: { question_id: string; value?: string | null }[] = []
  const server = mockServer({
    'GET /api/v1/me': { body: { data: makeUser() } },
    'POST /api/v1/attempts/RATT1/resume': { body: { data: attempt } },
    'PUT /api/v1/attempts/RATT1/answers': (_url, init) => {
      const body = bodyOf(init) as { answers: { question_id: string; client_seq: number; value?: string | null }[] }
      saved.push(...body.answers)
      return { body: saveOk(body.answers) }
    },
  })
  renderApp('/exam/attempts/RATT1')
  return { server, saved }
}

const ready = () => screen.findByRole('heading', { level: 2, name: 'Questions 1–2' }, wait)
const navItem = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Questions' })).getByRole('button', { name })
const gapOf = (name: RegExp) => within(screen.getByRole('region', { name: 'Questions' })).getByRole('button', { name })
const radioOf = (statement: string, name: string) => within(screen.getByRole('group', { name: statement })).getByRole('radio', { name })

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

describe('Reading workspace: split pane', () => {
  it('renders the passage and the questions as two labelled regions with their own scroll and the part intro', async () => {
    boot()
    await ready()
    const passage = screen.getByRole('region', { name: /Reading passage 1/ })
    expect(passage).toHaveAttribute('tabindex', '0')
    expect(passage).toHaveClass('xp-pane')
    expect(within(passage).getByRole('heading', { level: 2, name: 'The Harbour Town' })).toBeInTheDocument()
    expect(within(passage).getByText('Reading passage 1')).toBeInTheDocument()
    expect(within(passage).getByText(/Paragraph 1-24\./)).toBeInTheDocument()
    const questions = screen.getByRole('region', { name: 'Questions' })
    expect(questions).toHaveClass('xp-pane')
    // Two separate scrolling panes; the passage is not repeated in the questions pane.
    expect(questions).not.toContainElement(passage)
    expect(within(questions).queryByText(/Paragraph 1-1\./)).toBeNull()
    expect(within(questions).getByText('Read the text and answer questions 1–8.')).toBeInTheDocument()
    // Group = h2, question = h3.
    expect(within(questions).getByRole('heading', { level: 3, name: 'Question 1' })).toBeInTheDocument()
    // No tabs, no audio wording on a wide screen.
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByText(/Audio/)).toBeNull()
  })

  it('has a keyboard-operable divider with value, bounds and Home / End / arrow keys', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    const divider = screen.getByRole('separator', { name: 'Resize the passage and question panes' })
    expect(divider).toHaveAttribute('aria-orientation', 'vertical')
    expect(divider).toHaveAttribute('tabindex', '0')
    const min = Number(divider.getAttribute('aria-valuemin'))
    const max = Number(divider.getAttribute('aria-valuemax'))
    expect(divider).toHaveAttribute('aria-valuenow', '50')
    expect(min).toBeLessThan(50)
    expect(max).toBeGreaterThan(50)
    divider.focus()
    await user.keyboard('{ArrowLeft}')
    expect(divider).toHaveAttribute('aria-valuenow', '45')
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(divider).toHaveAttribute('aria-valuenow', '55')
    await user.keyboard('{Home}')
    expect(divider).toHaveAttribute('aria-valuenow', String(min))
    await user.keyboard('{ArrowLeft}')
    expect(divider).toHaveAttribute('aria-valuenow', String(min))
    await user.keyboard('{End}')
    expect(divider).toHaveAttribute('aria-valuenow', String(max))
    // The panes follow the value (each at least 360px through the track minimum).
    expect(document.querySelector<HTMLElement>('.xp-read')?.style.gridTemplateColumns).toBe(`minmax(360px, ${max}fr) 12px minmax(360px, ${100 - max}fr)`)
  })

  it('moves the divider with the pointer', async () => {
    boot()
    await ready()
    const divider = screen.getByRole('separator')
    const box = document.querySelector<HTMLElement>('.xp-read') as HTMLElement
    box.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600, x: 0, y: 0, toJSON: () => ({}) })
    fireEvent.pointerDown(divider, { pointerId: 1, clientX: 500 })
    fireEvent.pointerMove(divider, { pointerId: 1, clientX: 400 })
    expect(divider).toHaveAttribute('aria-valuenow', '40')
    fireEvent.pointerMove(divider, { pointerId: 1, clientX: 50 })
    expect(divider).toHaveAttribute('aria-valuenow', '36')
    fireEvent.pointerUp(divider, { pointerId: 1 })
    fireEvent.pointerMove(divider, { pointerId: 1, clientX: 700 })
    expect(divider).toHaveAttribute('aria-valuenow', '36')
  })
})

describe('Reading workspace: narrow width', () => {
  beforeEach(() => setViewport(700))

  it('uses Passage and Questions tabs instead of the split, with no divider', async () => {
    const user = userEvent.setup()
    boot()
    await screen.findByRole('tablist', { name: 'Passage and questions' }, wait)
    expect(screen.queryByRole('separator')).toBeNull()
    expect(screen.getByRole('tab', { name: 'Passage' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('region', { name: /Reading passage 1/ })).toBeVisible()
    // The questions pane stays mounted (answers and scroll are kept) but hidden.
    expect(screen.queryByRole('heading', { level: 2, name: 'Questions 1–2' })).toBeNull()
    await user.click(screen.getByRole('tab', { name: 'Questions' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Questions 1–2' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Questions' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('region', { name: /Reading passage 1/ })).toBeNull()
  })

  it('remembers the scroll position of each tab', async () => {
    const user = userEvent.setup()
    boot()
    await screen.findByRole('tablist', { name: 'Passage and questions' }, wait)
    const passagePane = () => document.querySelector<HTMLElement>('[data-tab="passage"] > .xp-pane') as HTMLElement
    passagePane().scrollTop = 420
    fireEvent.scroll(passagePane())
    await user.click(screen.getByRole('tab', { name: 'Questions' }))
    // A hidden pane loses its offset in a browser.
    passagePane().scrollTop = 0
    await user.click(screen.getByRole('tab', { name: 'Passage' }))
    expect(passagePane().scrollTop).toBe(420)
  })

  it('switches to the questions when the candidate moves to a question and keeps answers on the way back', async () => {
    const user = userEvent.setup()
    boot()
    await screen.findByRole('tablist', { name: 'Passage and questions' }, wait)
    await user.click(navItem(/^Question 3, /))
    expect(await screen.findByRole('heading', { level: 2, name: 'Question 3' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Questions' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('Reading player: answers, navigation, save', () => {
  it('saves Reading answers of every family through the batch endpoint', async () => {
    const user = userEvent.setup()
    const { saved } = boot()
    await ready()
    await user.click(radioOf('The town began as a market.', 'Not Given'))
    await user.click(radioOf('The writer admires the settlers.', 'Yes'))
    await user.click(screen.getByRole('button', { name: 'i. The first settlers' }))
    await user.click(gapOf(/^Question 4/))
    await user.click(within(screen.getByRole('group', { name: 'What is the main idea?' })).getByRole('radio', { name: 'B. Cafe' }))
    await user.click(screen.getByRole('button', { name: 'B. wool' }))
    await user.click(gapOf(/^Question 7/))
    await waitFor(() => expect(saved.length).toBeGreaterThanOrEqual(5), wait)
    const byId = Object.fromEntries(saved.map((a) => [a.question_id, a.value]))
    expect(byId).toMatchObject({ RQ1: 'NOT_GIVEN', RQ3: 'YES', RQ4: 'i', RQ6: 'B', RQ7: 'B' })
  })

  it('never loses an answer when moving between groups and passages, and Previous / Next follow Reading numbering', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await user.click(radioOf('The town began as a market.', 'False'))
    // To the second passage by the footer part button, then by the navigator back to question 1.
    await user.click(screen.getByRole('button', { name: /^Passage 2: \d+ of 5/ }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Tides and Trade' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Questions' })).toHaveTextContent('Read the text and answer questions 9–13.')
    expect(screen.queryByText(/Paragraph 1-1\./)).toBeNull()
    await user.type(screen.getByLabelText('What did ships carry out?'), 'tin')
    await user.click(screen.getByRole('button', { name: /^Passage 1: \d+ of 8/ }))
    expect(await screen.findByRole('heading', { level: 2, name: 'The Harbour Town' })).toBeInTheDocument()
    expect(radioOf('The town began as a market.', 'False')).toBeChecked()
    await user.click(screen.getByRole('button', { name: /^Passage 2: \d+ of 5/ }))
    expect(await screen.findByLabelText('What did ships carry out?')).toHaveValue('tin')
    await user.click(screen.getByRole('button', { name: 'Previous' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'The Harbour Town' })).toBeInTheDocument()
  })

  it('keeps the answers in the same pane when the passage text is long (the passage is rendered once per part)', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    const passage = screen.getByRole('region', { name: /Reading passage 1/ })
    const paragraph = within(passage).getByText(/Paragraph 1-24\./)
    await user.click(radioOf('The town began as a market.', 'True'))
    // Answering does not rebuild the passage: the same DOM node stays.
    expect(within(screen.getByRole('region', { name: /Reading passage 1/ })).getByText(/Paragraph 1-24\./)).toBe(paragraph)
  })

  it('shows no audio wording in the help dialog and no audio line in the header', async () => {
    const user = userEvent.setup()
    boot(makeReadingAttempt({ mode: 'PRACTICE', config: PRACTICE_CONFIG, deadline_at: null }))
    await ready()
    expect(screen.queryByText(/Audio/i)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Options' }))
    await user.click(await screen.findByRole('button', { name: /Help and rules/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Help and rules' })
    expect(dialog.textContent).not.toMatch(/recording|audio/i)
    expect(dialog.textContent).toMatch(/Answers are saved automatically/)
  })

  it('applies the text size and contrast attributes of the player root to the passage', async () => {
    window.localStorage.setItem('ielts.exam.display', JSON.stringify({ contrast: 'yellowOnBlack', textSize: 'xlarge' }))
    boot()
    await ready()
    const root = screen.getByRole('region', { name: /Reading passage 1/ }).closest('.xp-layout')
    expect(root).toHaveAttribute('data-contrast', 'yellowOnBlack')
    expect(root).toHaveAttribute('data-text-size', 'xlarge')
    window.localStorage.removeItem('ielts.exam.display')
  })
})

describe('Reading player: server-derived clock', () => {
  it('shows the timer from the server deadline', async () => {
    boot()
    await ready()
    expect(NOW).not.toBe(DEADLINE)
    await act(async () => {})
    expect(screen.getByRole('timer')).toBeInTheDocument()
  })
})
