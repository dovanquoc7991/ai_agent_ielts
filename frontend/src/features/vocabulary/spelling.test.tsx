import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Gamification, SpellItem, SpellListItem, SpellResult, SpellSession, SpellSummary, SpellWeakSpots, VocabSettings } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makePlan, planReply } from '../../test/planHelpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 5000 }
const V = '/api/v1/vocabulary'
const S = `${V}/spelling`
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-AU', show_vi: true, sound: false, speech_rate: 1 }
const base = {
  'GET /api/v1/me': { body: { data: makeUser() } },
  'GET /api/v1/me/plan': planReply(makePlan('FREE')),
  [`GET ${V}/settings`]: { body: { data: settings } },
}

const gamification = (lab: Gamification['lab']): { body: { data: Gamification } } => ({
  body: {
    data: {
      xp_total: 130,
      level: 2,
      xp_to_next: 170,
      today: { date: '2026-12-08', xp: 0, reviews: 0, game_rounds: 0, goal_met: false, caps: { review: { earned: 0, cap: 100 }, game: { earned: 0, cap: 100 } } },
      streak: { current: 0, longest: 0, freezes_available: 0 },
      games: { plan: 'FREE', games_per_day: 5, used_today: 0, remaining: 5, resets_at: '2026-12-09T00:00:00Z' },
      lab,
    },
  },
})
const labQuota = (remaining: number | null, per = 5): Gamification['lab'] => ({ plan: 'FREE', lab_sessions_per_day: remaining === null ? null : per, used_today: 0, remaining, resets_at: '2026-12-09T00:00:00Z' })

const weak = (over: Partial<SpellWeakSpots> = {}) => ({
  body: {
    data: {
      pairs: [
        { kind: 'LETTER', expected: 'B', actual: 'D', count: 4, last_at: '2026-12-08T10:00:00Z' },
        { kind: 'DIGIT', expected: '5', actual: null, count: 2, last_at: '2026-12-08T10:00:00Z' },
      ],
      levels: [{ category: 'PHONE', level: 3, recent_pct: 82 }],
      ...over,
    } satisfies SpellWeakSpots,
  },
})
const rows = (list: Partial<SpellListItem>[]) => ({
  body: {
    data: list.map((r, i) => ({
      id: `H${i}`,
      mode: 'TRAINING',
      category: 'PHONE',
      level: 2,
      accent: 'en-GB',
      status: 'SUBMITTED',
      item_count: 10,
      correct_count: 7,
      score_pct: 70,
      started_at: '2026-12-08T03:00:00Z',
      submitted_at: '2026-12-08T03:05:00Z',
      ...r,
    })),
    links: {},
    meta: { current_page: 1, per_page: 5, total: list.length, last_page: 1 },
  },
})

const item = (position: number, over: Partial<SpellItem> = {}): SpellItem => ({
  position,
  category: 'PHONE',
  label: 'Phone number',
  input_hint: 'digits',
  max_plays: null,
  script: { v: 1, locale: 'en-AU', tokens: [] },
  utterances: [
    { text: 'double seven', pause_ms: 500 },
    { text: 'oh', pause_ms: 500 },
  ],
  answered: false,
  ...over,
})
const session = (items: SpellItem[], over: Partial<SpellSession> = {}): SpellSession => ({
  id: 'L1',
  mode: 'TRAINING',
  category: 'PHONE',
  level: 3,
  accent: 'en-AU',
  status: 'ACTIVE',
  item_count: items.length,
  correct_count: null,
  score_pct: null,
  audio: { kind: 'synth' },
  started_at: '2026-12-08T10:00:00Z',
  expires_at: '2026-12-08T11:00:00Z',
  submitted_at: null,
  items,
  ...over,
})
const ok = (position: number, over: Partial<SpellResult> = {}): { body: { data: SpellResult } } => ({
  body: { data: { position, recorded: true, correct: true, expected: '77 0', diff: [], error_tags: [], explanation: null, duplicate: false, ...over } },
})
const bad = (position: number) =>
  ok(position, {
    correct: false,
    expected: 'BD',
    diff: [
      { op: 'match', expected: 'B', actual: 'B', pos: 0 },
      { op: 'sub', expected: 'D', actual: 'T', pos: 1 },
      { op: 'ins', expected: null, actual: 'X', pos: 2 },
    ],
    error_tags: [{ tag: 'letter_swap', expected: 'D', actual: 'T' }],
    explanation: 'Position 2: you typed T, the answer has D.',
  })
const summary = (over: Partial<SpellSummary> = {}): { body: { data: SpellSummary } } => ({
  body: {
    data: {
      ...session([]),
      status: 'SUBMITTED',
      item_count: 2,
      correct_count: 1,
      score_pct: 50,
      answered: 2,
      per_category: [],
      confusions: [{ kind: 'LETTER', expected: 'D', actual: 'T', count: 2 }],
      xp_awarded: 7,
      xp: { xp_total: 137, level: 2, xp_to_next: 163 },
      results: [
        { position: 1, answered: true, correct: true, expected: '77 0', given: '770', diff: [], error_tags: [], explanation: null },
        { position: 2, answered: true, correct: false, expected: 'BD', given: 'BTX', diff: [{ op: 'sub', expected: 'D', actual: 'T', pos: 1 }], error_tags: [], explanation: null },
      ],
      ...over,
    } as SpellSummary,
  },
})
const failure = (status: number, body: Record<string, unknown>) => ({ status, body: { message: 'Refused', request_id: 'r1', ...body } })
const posted = (server: ReturnType<typeof mockServer>, path: string) => server.calls.filter((c) => c.method === 'POST' && c.path === path)

/** A speech synthesis whose utterances end by themselves. */
function stubSpeech() {
  const spoken: { text: string; lang: string; rate: number }[] = []
  class U {
    lang = ''
    rate = 1
    voice: unknown = null
    onstart: (() => void) | null = null
    onend: (() => void) | null = null
    onerror: (() => void) | null = null
    text: string
    constructor(text: string) {
      this.text = text
    }
  }
  vi.stubGlobal('SpeechSynthesisUtterance', U)
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => [{ lang: 'en-AU', name: 'Karen' }],
    speak: (u: U) => {
      spoken.push({ text: u.text, lang: u.lang, rate: u.rate })
      setTimeout(() => u.onend?.(), 0)
    },
    cancel: () => undefined,
    addEventListener: () => undefined,
  })
  return spoken
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
  window.localStorage.clear()
})
afterEach(() => {
  resetViewport()
  vi.unstubAllGlobals()
})

type Table = Parameters<typeof mockServer>[0]
const hubServer = (extra: Table = {}) =>
  mockServer({
    ...base,
    [`GET ${V}/gamification`]: gamification(labQuota(3)),
    [`GET ${S}/weak-spots`]: weak(),
    [`GET ${S}/sessions`]: rows([]),
    ...extra,
  })

describe('Spelling lab hub', () => {
  it('adds Spelling lab to the vocabulary nav and offers the six categories with their descriptions', async () => {
    hubServer()
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling')
    expect(await screen.findByRole('heading', { level: 1, name: 'Spelling lab' }, wait)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Vocabulary sections' })
    const link = within(nav).getByRole('link', { name: 'Spelling lab' })
    expect(link).toHaveAttribute('href', '/dashboard/vocabulary/spelling')
    expect(link).toHaveAttribute('aria-current', 'page')
    const group = screen.getByRole('group', { name: 'What do you want to hear?' })
    expect(within(group).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Alphabet', 'Names', 'Phone numbers', 'Addresses', 'Dates and times', 'Emails and websites'])
    expect(group).toHaveAccessibleDescription(/Letters said one by one/)
    await user.click(within(group).getByRole('radio', { name: 'Phone numbers' }))
    expect(group).toHaveAccessibleDescription(/double seven/)
  })

  it('describes the levels in plain words and starts at the tracked level of the category', async () => {
    hubServer()
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling')
    const levels = await screen.findByRole('group', { name: 'Level' }, wait)
    expect(levels).toHaveAccessibleDescription('Level 1: slow, letter by letter, easy-to-tell sounds.')
    await user.click(screen.getByRole('radio', { name: 'Phone numbers' }))
    await waitFor(() => expect(within(levels).getByRole('radio', { name: 'Level 3' })).toBeChecked())
    expect(levels).toHaveAccessibleDescription(/Level 3: steady pace/)
    await user.click(within(levels).getByRole('radio', { name: 'Level 5' }))
    expect(levels).toHaveAccessibleDescription(/self-corrections/)
  })

  it('defaults the accent to the learner setting and shows the free sessions left', async () => {
    hubServer()
    renderApp('/dashboard/vocabulary/spelling')
    expect(await screen.findByText('3 of 5 free sessions left today', undefined, wait)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Accent' })).toHaveValue('en-AU'))
    expect(screen.getByRole('combobox', { name: 'Items' })).toHaveValue('10')
  })

  it('starts a session with the chosen options and opens the play page', async () => {
    const server = hubServer({
      [`POST ${S}/sessions`]: { status: 201, body: { data: session([item(1)]) } },
      [`GET ${S}/sessions/L1`]: { body: { data: session([item(1)]) } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling')
    await user.click(await screen.findByRole('radio', { name: 'Phone numbers' }, wait))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Accent' }), 'en-US')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Items' }), '5')
    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(await screen.findByText('Item 1 of 1', undefined, wait)).toBeInTheDocument()
    expect(posted(server, `${S}/sessions`)[0].body).toEqual({ category: 'PHONE', level: 3, accent: 'en-US', item_count: 5 })
  })

  it('shows the weak spots as plain sentences, and an empty state', async () => {
    hubServer()
    const { unmount } = renderApp('/dashboard/vocabulary/spelling')
    const list = await screen.findByRole('list', { name: 'Your weak spots' }, wait)
    expect(within(list).getByText('You often hear B as D')).toBeInTheDocument()
    expect(within(list).getByText('4 times')).toBeInTheDocument()
    expect(within(list).getByText('You often miss 5')).toBeInTheDocument()
    unmount()
    hubServer({ [`GET ${S}/weak-spots`]: weak({ pairs: [], levels: [] }) })
    renderApp('/dashboard/vocabulary/spelling')
    expect(await screen.findByText(/No patterns yet/, undefined, wait)).toBeInTheDocument()
  })

  it('lists recent sessions with Resume and View results (no link for expired ones)', async () => {
    hubServer({ [`GET ${S}/sessions`]: rows([{ id: 'A1', status: 'ACTIVE', correct_count: null }, { id: 'F1' }, { id: 'X1', status: 'EXPIRED' }]) })
    renderApp('/dashboard/vocabulary/spelling')
    const list = await screen.findByRole('list', { name: 'Recent sessions' }, wait)
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(within(items[0]).getByRole('link', { name: /Resume/ })).toHaveAttribute('href', '/dashboard/vocabulary/spelling/A1')
    expect(within(items[1]).getByText(/7 of 10 correct/)).toBeInTheDocument()
    expect(within(items[1]).getByRole('link', { name: /View results/ })).toHaveAttribute('href', '/dashboard/vocabulary/spelling/F1')
    expect(within(items[2]).queryByRole('link')).toBeNull()
  })

  it('with no sessions left, shows the limit with a pricing link and disables Start', async () => {
    hubServer({ [`GET ${V}/gamification`]: gamification(labQuota(0)) })
    renderApp('/dashboard/vocabulary/spelling')
    expect(await screen.findByText('0 of 5 free sessions left today', undefined, wait)).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/pricing')
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled()
  })

  it('shows the daily_limit refusal of a start, and says unlimited for open plans', async () => {
    hubServer({
      [`POST ${S}/sessions`]: failure(403, { code: 'forbidden', reason: 'daily_limit', quota: { plan: 'FREE', lab_sessions_per_day: 5, used_today: 5, remaining: 0, resets_at: 'x' }, links: { pricing: '/pricing' } }),
    })
    const user = userEvent.setup()
    const { unmount } = renderApp('/dashboard/vocabulary/spelling')
    await user.click(await screen.findByRole('button', { name: 'Start' }, wait))
    const box = (await screen.findByText('No free sessions left today', undefined, wait)).closest('.alert') as HTMLElement
    expect(box).toHaveTextContent('5 Spelling lab sessions a day')
    expect(within(box).getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/pricing')
    unmount()
    hubServer({ [`GET ${V}/gamification`]: gamification(labQuota(null)) })
    renderApp('/dashboard/vocabulary/spelling')
    expect(await screen.findByText('Unlimited sessions', undefined, wait)).toBeInTheDocument()
  })

  it('shows not_available as a friendly message', async () => {
    hubServer({ [`POST ${S}/sessions`]: failure(422, { code: 'validation_failed', reason: 'not_available' }) })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling')
    await user.click(await screen.findByRole('button', { name: 'Start' }, wait))
    expect(await screen.findByText('Not available yet', undefined, wait)).toBeInTheDocument()
  })

  it('is reachable from the Games hub', async () => {
    mockServer({
      ...base,
      [`GET ${V}/gamification`]: gamification(labQuota(3)),
      [`GET ${V}/games`]: { body: { data: [], links: {}, meta: { current_page: 1, per_page: 5, total: 0, last_page: 1 } } },
      [`GET ${V}/decks`]: { body: { data: [], links: {}, meta: { current_page: 1, per_page: 50, total: 0, last_page: 1 } } },
      [`GET ${V}/topics`]: { body: { data: [] } },
    })
    renderApp('/dashboard/vocabulary/games')
    expect(await screen.findByRole('link', { name: 'Open the Spelling lab' }, wait)).toHaveAttribute('href', '/dashboard/vocabulary/spelling')
  })
})

const playServer = (s: SpellSession, extra: Table = {}) =>
  mockServer({ ...base, [`GET ${S}/sessions/${s.id}`]: { body: { data: s } }, [`GET ${V}/gamification`]: gamification(labQuota(3)), ...extra })

describe('Spelling lab play', () => {
  it('shows one item with the numeric answer field, never focuses it, and plays only after the Play tap', async () => {
    const spoken = stubSpeech()
    playServer(session([item(1)]))
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    const field = await screen.findByRole('textbox', { name: /Phone number/ }, wait)
    expect(field).toHaveAttribute('inputmode', 'numeric')
    expect(field).toHaveAttribute('type', 'text')
    expect(field).toHaveAttribute('maxlength', '120')
    expect(field.className).toContain('field__input')
    expect(field).not.toHaveFocus()
    expect(spoken).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Play' }))
    await waitFor(() => expect(spoken.map((u) => u.text)).toEqual(['double seven', 'oh']), wait)
    expect(spoken[0]).toMatchObject({ lang: 'en-AU', rate: 1 })
    expect(await screen.findByText(/Plays: 1/)).toBeInTheDocument()
    expect(await screen.findByText(/Finished playing/, undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Replay' })).toBeEnabled()
  })

  it('slow speed lowers the speech rate, and the plays counter stops at max_plays', async () => {
    const spoken = stubSpeech()
    playServer(session([item(1, { max_plays: 2 })]))
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    await screen.findByText('Plays: 0 of 2', undefined, wait)
    const slow = screen.getByRole('button', { name: 'Slow speed' })
    expect(slow).toHaveAttribute('aria-pressed', 'false')
    await user.click(slow)
    expect(slow).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Play' }))
    await waitFor(() => expect(spoken.length).toBeGreaterThanOrEqual(1), wait)
    expect(spoken[0].rate).toBeCloseTo(0.7)
    await user.click(screen.getByRole('button', { name: 'Replay' }))
    expect(await screen.findByText('Plays: 2 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Replay' })).toBeDisabled()
  })

  it('submits with Enter, sends plays and response_ms, then shows correct, the answer and Next', async () => {
    stubSpeech()
    const server = playServer(session([item(1), item(2)]), { [`POST ${S}/sessions/L1/answer`]: ok(1) })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    await user.click(await screen.findByRole('button', { name: 'Play' }, wait))
    await user.type(screen.getByRole('textbox', { name: /Phone number/ }), '77 0{Enter}')
    const box = (await screen.findByText('Correct!', undefined, wait)).closest('.game-feedback__box') as HTMLElement
    expect(box).toHaveTextContent('Answer: 77 0')
    const body = posted(server, `${S}/sessions/L1/answer`)[0].body as Record<string, unknown>
    expect(body).toMatchObject({ position: 1, answer: '77 0', plays: 1 })
    expect(typeof body.response_ms).toBe('number')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus())
    expect(screen.getByRole('textbox', { name: /Phone number/ })).toHaveAttribute('readonly')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Item 2 of 2')).toBeInTheDocument()
  })

  it('renders the diff with icons and text (not colour alone), the tag explanation and Replay slowly', async () => {
    const spoken = stubSpeech()
    playServer(session([item(1, { category: 'ALPHABET', input_hint: 'letters', label: 'Code' })]), { [`POST ${S}/sessions/L1/answer`]: bad(1) })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    const field = await screen.findByRole('textbox', { name: /Code/ }, wait)
    expect(field).toHaveAttribute('autocapitalize', 'characters')
    expect(field).toHaveAttribute('inputmode', 'text')
    await user.type(field, 'btx{Enter}')
    expect(await screen.findByText('Not quite', undefined, wait)).toBeInTheDocument()
    const diff = screen.getByRole('list', { name: 'Answer compared with what you typed' })
    const cells = within(diff).getAllByRole('listitem')
    expect(cells.map((c) => c.getAttribute('data-state'))).toEqual(['match', 'wrong', 'extra'])
    expect(cells[0]).toHaveTextContent('B: correct')
    expect(cells[1]).toHaveTextContent('Wrong: the answer has D, you typed T')
    expect(cells[2]).toHaveTextContent('Extra: you typed X')
    expect(cells[1].querySelector('svg')).not.toBeNull()
    expect(screen.getByText('You typed T where the answer has D. These letters sound alike.')).toBeInTheDocument()
    expect(screen.getByText('Top: the answer. Bottom: what you typed.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Replay slowly' }))
    await waitFor(() => expect(spoken.at(-1)?.rate).toBeCloseTo(0.7), wait)
  })

  it('shows the transcript only when asked, marks the item as assisted and keeps scoring it', async () => {
    stubSpeech()
    playServer(session([item(1)]), { [`POST ${S}/sessions/L1/answer`]: ok(1) })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    await screen.findByRole('button', { name: 'Play' }, wait)
    expect(screen.queryByText(/double seven/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Show transcript' }))
    expect(screen.getByText('double seven · oh')).toBeInTheDocument()
    expect(screen.getByText(/marked as assisted/)).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /Phone number/ }), '770{Enter}')
    expect(await screen.findByText('Correct!', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Assisted: you used the transcript.')).toBeInTheDocument()
  })

  it('without speech synthesis shows a clear message, disables Play and still offers the transcript', async () => {
    vi.stubGlobal('speechSynthesis', undefined)
    Reflect.deleteProperty(window, 'speechSynthesis')
    playServer(session([item(1)]))
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    expect(await screen.findByText('Sound is not available', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Show transcript' }))
    expect(screen.getByText('double seven · oh')).toBeInTheDocument()
  })

  it('retries a failed answer with the same request', async () => {
    stubSpeech()
    let n = 0
    const server = playServer(session([item(1)]), {
      [`POST ${S}/sessions/L1/answer`]: () => (++n === 1 ? failure(500, { code: 'server_error' }) : ok(1)),
    })

    it('surfaces hearts_exhausted without retrying and preserves the unanswered item', async () => {
      stubSpeech()
      const server = playServer(session([item(1), item(2)]), {
        [`POST ${S}/sessions/L1/answer`]: failure(403, { code: 'forbidden', reason: 'hearts_exhausted', message: 'No hearts remain' }),
      })
      const user = userEvent.setup()
      renderApp('/dashboard/vocabulary/spelling/L1')
      const field = await screen.findByRole('textbox', { name: /Phone number/ }, wait)
      await user.type(field, '770{Enter}')
      expect(await screen.findByRole('alert')).toHaveTextContent('No hearts remain today')
      expect(screen.getByText('Item 1 of 2')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
      expect(posted(server, `${S}/sessions/L1/answer`)).toHaveLength(1)
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    await user.type(await screen.findByRole('textbox', { name: /Phone number/ }, wait), '770{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Try again' }, wait))
    expect(await screen.findByText('Correct!', undefined, wait)).toBeInTheDocument()
    const calls = posted(server, `${S}/sessions/L1/answer`)
    expect(calls).toHaveLength(2)
    expect(calls[1].body).toEqual(calls[0].body)
  })

  it('shows the expired message when the server says session_expired', async () => {
    stubSpeech()
    playServer(session([item(1)]), { [`POST ${S}/sessions/L1/answer`]: failure(409, { code: 'conflict', reason: 'session_expired' }) })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    await user.type(await screen.findByRole('textbox', { name: /Phone number/ }, wait), '770{Enter}')
    expect(await screen.findByRole('heading', { name: 'This session has expired' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the Spelling lab' })).toHaveAttribute('href', '/dashboard/vocabulary/spelling')
  })

  it('an EXPIRED session opens on the expired message', async () => {
    playServer(session([item(1)], { status: 'EXPIRED' }))
    renderApp('/dashboard/vocabulary/spelling/L1')
    expect(await screen.findByRole('heading', { name: 'This session has expired' }, wait)).toBeInTheDocument()
  })

  it('finishes once, shows the results (score, XP, confusions, expected vs typed) and practises again', async () => {
    stubSpeech()
    const items = [item(1), item(2, { category: 'ALPHABET', input_hint: 'letters', label: 'Code' })]
    const server = playServer(session(items), {
      [`POST ${S}/sessions/L1/answer`]: (_url, init) => (JSON.parse(String(init?.body)).position === 1 ? ok(1) : bad(2)),
      [`POST ${S}/sessions/L1/finish`]: summary(),
      [`POST ${S}/sessions`]: { status: 201, body: { data: session([item(1)], { id: 'L2' }) } },
      [`GET ${S}/sessions/L2`]: { body: { data: session([item(1)], { id: 'L2' }) } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    await user.type(await screen.findByRole('textbox', { name: /Phone number/ }, wait), '770{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Next' }, wait))
    await user.type(await screen.findByRole('textbox', { name: /Code/ }, wait), 'btx{Enter}')
    await user.click(await screen.findByRole('button', { name: 'See results' }, wait))
    const heading = await screen.findByRole('heading', { name: 'Session results' }, wait)
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(screen.getByText('+7 XP')).toBeInTheDocument()
    expect(screen.getByText('You often hear D as T')).toBeInTheDocument()
    const rowsEl = document.querySelectorAll('.spell-results__row')
    expect(rowsEl).toHaveLength(2)
    expect(rowsEl[1]).toHaveTextContent('Answer: BD')
    expect(rowsEl[1]).toHaveTextContent('You typed: BTX')
    expect(posted(server, `${S}/sessions/L1/finish`)).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Practise again' }))
    expect(await screen.findByText('Item 1 of 1', undefined, wait)).toBeInTheDocument()
    expect(posted(server, `${S}/sessions`)[0].body).toEqual({ category: 'PHONE', level: 3, accent: 'en-AU', item_count: 2 })
  })

  it('opens a submitted session straight on its results (finish is idempotent)', async () => {
    const answered = [item(1, { answered: true, result: ok(1).body.data }), item(2, { answered: true, result: bad(2).body.data })]
    const server = playServer(session(answered, { status: 'SUBMITTED', correct_count: 1, score_pct: 50 }), { [`POST ${S}/sessions/L1/finish`]: summary() })
    renderApp('/dashboard/vocabulary/spelling/L1')
    expect(await screen.findByRole('heading', { name: 'Session results' }, wait)).toBeInTheDocument()
    expect(posted(server, `${S}/sessions/L1/finish`)).toHaveLength(1)
  })

  it('resumes an active session at the first open item with the stored results', async () => {
    stubSpeech()
    playServer(session([item(1, { answered: true, result: ok(1).body.data }), item(2)]))
    renderApp('/dashboard/vocabulary/spelling/L1')
    expect(await screen.findByText('Item 2 of 2', undefined, wait)).toBeInTheDocument()
    await act(async () => undefined)
    expect(screen.queryByText('Correct!')).toBeNull()
  })
})
