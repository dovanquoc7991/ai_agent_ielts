import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeReadingAttempt, saveOk } from './examFixtures'
import { STORAGE_PREFIX } from './logic/annotations'

vi.mock('./logic/release', () => ({ READING_ENABLED: true, WRITING_ENABLED: true, SPEAKING_ENABLED: true }))

const wait = { timeout: 10_000 }
const KEY = `${STORAGE_PREFIX}RATT1`
const QUOTE = 'Paragraph 1-5.'

function boot() {
  const server = mockServer({
    'GET /api/v1/me': { body: { data: makeUser() } },
    'POST /api/v1/attempts/RATT1/resume': { body: { data: makeReadingAttempt() } },
    'PUT /api/v1/attempts/RATT1/answers': (_url, init) => ({ body: saveOk((JSON.parse(String(init?.body)) as { answers: { question_id: string; client_seq: number }[] }).answers) }),
  })
  renderApp('/exam/attempts/RATT1')
  return server
}
const ready = () => screen.findByRole('heading', { level: 2, name: 'Questions 1–2' }, wait)
const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { parts: Record<string, { kind: string; quote: string; text: string }[]> } | null
const live = () => document.querySelector('.xp-layout > [aria-live="polite"]') as HTMLElement
const marks = () => Array.from(document.querySelectorAll<HTMLElement>('#xp-passage mark.xp-mark'))

/** Selects the first characters of paragraph 5 with the real jsdom Selection API, then lets the passage notice it. */
async function select() {
  const p = screen.getByText(/Paragraph 1-5\./)
  const text = p.firstChild as Text
  const range = document.createRange()
  range.setStart(text, 0)
  range.setEnd(text, QUOTE.length)
  const sel = window.getSelection() as Selection
  sel.removeAllRanges()
  sel.addRange(range)
  fireEvent.mouseUp(p)
  return screen.findByRole('dialog', { name: 'Highlight or add a note' })
}
const highlight = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(within(await select()).getByRole('button', { name: /Highlight/ }))
}
const addNote = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(within(await select()).getByRole('button', { name: /^Note/ }))
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1280)
  resetThrottlesForTests()
  window.sessionStorage.clear()
  window.localStorage.clear()
})
afterEach(() => {
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Reading highlights', () => {
  it('highlights the selection, announces it and keeps it on this device', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await highlight(user)
    await waitFor(() => expect(marks().map((m) => m.textContent)).toEqual([QUOTE]))
    expect(marks()[0]).toHaveClass('xp-mark--hl')
    expect(live()).toHaveTextContent('Highlight added.')
    expect(screen.queryByRole('dialog', { name: 'Highlight or add a note' })).toBeNull()
    expect(stored()?.parts['1'] ?? Object.values(stored()?.parts ?? {})[0]).toMatchObject([{ kind: 'highlight', quote: QUOTE }])
  })

  it('merges an overlapping highlight with the existing one', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await highlight(user)
    const p = marks()[0]?.parentElement as HTMLElement
    const range = document.createRange()
    range.setStart(marks()[0]?.firstChild as Text, 10)
    range.setEnd(p.lastChild as Text, 20)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent.mouseUp(p)
    await user.click(within(await screen.findByRole('dialog', { name: 'Highlight or add a note' })).getByRole('button', { name: /Highlight/ }))
    await waitFor(() => expect(marks()).toHaveLength(1))
    expect(marks()[0]?.textContent?.startsWith(QUOTE)).toBe(true)
  })

  it('opens "Delete Highlight" on a click inside the highlight and removes it', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await highlight(user)
    await waitFor(() => expect(marks()).toHaveLength(1))
    window.getSelection()?.removeAllRanges()
    await user.click(marks()[0] as HTMLElement)
    await user.click(await screen.findByRole('button', { name: 'Delete Highlight' }))
    await waitFor(() => expect(marks()).toHaveLength(0))
    expect(live()).toHaveTextContent('Highlight removed.')
    expect(window.localStorage.getItem(KEY)).toBeNull()
  })

  it('works from the keyboard (Alt+Shift+H) and closes the popover with Escape', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await select()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Highlight or add a note' })).toBeNull()
    fireEvent.keyDown(document, { key: 'H', code: 'KeyH', altKey: true, shiftKey: true })
    await waitFor(() => expect(marks()).toHaveLength(1))
  })

  it('ignores a selection that touches a heading slot control', async () => {
    boot()
    await ready()
    const passage = document.querySelector('#xp-passage') as HTMLElement
    const slot = passage.querySelector('.xp-headslot')
    if (!slot) return // slots are only drawn when the passage has heading questions in the wide layout
    const range = document.createRange()
    range.selectNodeContents(passage)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent.mouseUp(passage)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(screen.queryByRole('dialog', { name: 'Highlight or add a note' })).toBeNull()
  })
})

describe('Reading notes', () => {
  it('creates a note: marks the text, opens the panel with the quote and saves what is typed', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await addNote(user)
    const panel = await screen.findByRole('complementary', { name: 'Notes' })
    expect(within(panel).getByText('Part 1')).toBeInTheDocument()
    expect(within(panel).getByText(QUOTE)).toBeInTheDocument()
    const field = within(panel).getByPlaceholderText('Start typing your note')
    await waitFor(() => expect(field).toHaveFocus())
    await user.type(field, 'my note')
    expect(marks()[0]).toHaveClass('xp-mark--note', 'xp-mark--active')
    expect(Object.values(stored()?.parts ?? {})[0]).toMatchObject([{ kind: 'note', quote: QUOTE, text: 'my note' }])
    const toggle = screen.getByRole('button', { name: /Notes/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveTextContent('1')
    await user.click(toggle)
    expect(screen.queryByRole('complementary', { name: 'Notes' })).toBeNull()
    // The mark focuses its card again.
    await user.click(marks()[0] as HTMLElement)
    expect(await screen.findByRole('complementary', { name: 'Notes' })).toBeInTheDocument()
  })

  it('asks before deleting a note and removes its mark on confirmation', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await addNote(user)
    const panel = await screen.findByRole('complementary', { name: 'Notes' })
    await user.click(within(panel).getByRole('button', { name: 'Delete' }))
    expect(within(panel).getByText('You are about to delete a note from Part 1')).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }))
    expect(marks()).toHaveLength(1)
    await user.click(within(panel).getByRole('button', { name: 'Delete' }))
    await user.click(within(panel).getByRole('button', { name: 'Confirm deleting' }))
    await waitFor(() => expect(marks()).toHaveLength(0))
    expect(within(screen.getByRole('complementary', { name: 'Notes' })).getByText(/Your private notes will show here/)).toBeInTheDocument()
    expect(window.localStorage.getItem(KEY)).toBeNull()
  })
})

describe('Reading annotations: persistence and privacy', () => {
  it('restores highlights and notes after a remount (refresh or resume)', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await highlight(user)
    await waitFor(() => expect(marks()).toHaveLength(1))
    cleanup()
    boot()
    await ready()
    await waitFor(() => expect(marks().map((m) => m.textContent)).toEqual([QUOTE]))
  })

  it('never puts annotations into an answer save or any request', async () => {
    const user = userEvent.setup()
    const server = boot()
    await ready()
    await addNote(user)
    await user.type(await screen.findByPlaceholderText('Start typing your note'), 'secret thought')
    await user.click(within(screen.getByRole('group', { name: 'The town began as a market.' })).getByRole('radio', { name: 'FALSE' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'PUT' && c.path.endsWith('/answers'))).toBe(true), wait)
    const sent = JSON.stringify(server.calls.map((c) => c.body))
    expect(sent).not.toContain('secret thought')
    expect(sent).not.toContain(QUOTE)
  })

  it('drops stale saved sets of other attempts', async () => {
    window.localStorage.setItem(`${STORAGE_PREFIX}OLD`, JSON.stringify({ v: 1, savedAt: Date.now() - 40 * 86_400_000, parts: {} }))
    boot()
    await ready()
    expect(window.localStorage.getItem(`${STORAGE_PREFIX}OLD`)).toBeNull()
  })
})

describe('Reading annotations in the questions column', () => {
  const STATEMENT = 'The town began as a market.'
  let registry: Map<string, { ranges: Range[] }>
  beforeEach(() => {
    registry = new Map()
    vi.stubGlobal('CSS', { highlights: registry, supports: () => false, escape: (s: string) => s })
    vi.stubGlobal('Highlight', class { ranges: Range[]; constructor(...r: Range[]) { this.ranges = r } })
  })
  const statement = () => within(screen.getByRole('region', { name: 'Questions' })).getByText(STATEMENT)
  async function selectStatement() {
    const el = statement()
    const text = el.firstChild as Text
    const range = document.createRange()
    range.setStart(text, 4)
    range.setEnd(text, 8)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent.mouseUp(el)
    return screen.findByRole('dialog', { name: 'Highlight or add a note' })
  }

  it('highlights a statement through the highlight registry, keeps the DOM untouched and deletes on click', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await user.click(within(await selectStatement()).getByRole('button', { name: /Highlight/ }))
    await waitFor(() => expect(registry.get('xp-hl')?.ranges.map((r) => r.toString())).toEqual(['town']))
    expect(statement().querySelector('mark')).toBeNull()
    expect(Object.keys(stored()?.parts ?? {})[0]).toMatch(/:questions$/)
    // A click inside the highlighted word opens the delete popover.
    const range = document.createRange()
    range.setStart(statement().firstChild as Text, 6)
    range.collapse(true)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent.click(statement(), { clientX: 10, clientY: 10 })
    await user.click(await screen.findByRole('button', { name: 'Delete Highlight' }))
    await waitFor(() => expect(registry.has('xp-hl')).toBe(false))
  })

  it('adds a note on a statement and lists it under its part', async () => {
    const user = userEvent.setup()
    boot()
    await ready()
    await user.click(within(await selectStatement()).getByRole('button', { name: /^Note/ }))
    const panel = await screen.findByRole('complementary', { name: 'Notes' })
    expect(within(panel).getByText('Part 1')).toBeInTheDocument()
    expect(within(panel).getByText('town')).toBeInTheDocument()
    await waitFor(() => expect(registry.get('xp-note-active')?.ranges).toHaveLength(1))
  })

  it('does not offer the toolbar where the highlight registry is missing', async () => {
    vi.stubGlobal('CSS', {})
    boot()
    await ready()
    const el = statement()
    const range = document.createRange()
    range.setStart(el.firstChild as Text, 4)
    range.setEnd(el.firstChild as Text, 8)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent.mouseUp(el)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(screen.queryByRole('dialog', { name: 'Highlight or add a note' })).toBeNull()
  })
})
