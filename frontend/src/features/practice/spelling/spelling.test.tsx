import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpellGameStats, SpellItem, SpellResult, SpellSession, SpellSummary, SpellWeakSpots, VocabSettings } from '../../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog } from '../../../test/helpers'
import { makePlan, planReply } from '../../../test/planHelpers'
import { renderApp } from '../../../test/renderApp'

const wait = { timeout: 15000 }
vi.setConfig({ testTimeout: 30000 })
const V = '/api/v1/vocabulary'
const S = `${V}/spelling`
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-AU', show_vi: true, sound: false, speech_rate: 1 }
const base = {
  'GET /api/v1/me': { body: { data: makeUser() } },
  'GET /api/v1/me/plan': planReply(makePlan('FREE')),
  [`GET ${V}/settings`]: { body: { data: settings } },
  [`GET ${S}/sessions`]: { body: { data: [], links: {}, meta: { current_page: 1, per_page: 5, total: 0, last_page: 1 } } },
  [`GET ${S}/weak-spots`]: { body: { data: { pairs: [], levels: [{ category: 'PHONE', level: 3, recent_pct: 80 }] } satisfies SpellWeakSpots } },
}
const stat = (category: SpellGameStats['category'], over: Partial<SpellGameStats> = {}): SpellGameStats => ({
  category, level: null, sessions: 0, best_score_pct: null, avg_score_pct_30d: null, last_score_pct: null, last_played_at: null, ...over,
})
const stats = [
  stat('ALPHABET'), stat('NAME'), stat('PHONE', { level: 3, sessions: 4, best_score_pct: 90, avg_score_pct_30d: 74, last_score_pct: 80, last_played_at: '2026-12-08T10:00:00Z' }),
  stat('ADDRESS'), stat('DATE_TIME'), stat('EMAIL_WEB'),
]
const item = (position: number): SpellItem => ({
  position, category: 'PHONE', label: 'Phone number', input_hint: 'digits', max_plays: null, script: { v: 1, locale: 'en-AU', tokens: [] },
  utterances: [{ text: 'double seven', pause_ms: 500 }], answered: false,
})
const session = (items: SpellItem[]): SpellSession => ({
  id: 'L1', mode: 'TRAINING', category: 'PHONE', level: 3, accent: 'en-AU', status: 'ACTIVE', item_count: items.length, correct_count: null, score_pct: null,
  audio: { kind: 'synth' }, started_at: '2026-12-08T10:00:00Z', expires_at: '2026-12-08T11:00:00Z', submitted_at: null, items,
})
const result = (over: Partial<SpellResult> = {}) => ({
  body: { data: { position: 1, recorded: true, correct: true, expected: '77', diff: [], error_tags: [], explanation: null, duplicate: false, ...over } },
})
const summary = {
  body: {
    data: {
      ...session([]), status: 'SUBMITTED', item_count: 1, correct_count: 1, score_pct: 100, answered: 1, assisted_count: 1, duration_ms: 4800, avg_response_ms: 4800,
      best_streak: 1, per_category: [], confusions: [], xp_awarded: 7, xp: { xp_total: 137, level: 2, xp_to_next: 163 },
      results: [{ position: 1, answered: true, correct: true, expected: '77', given: '77', diff: [], error_tags: [], explanation: null }],
    } as SpellSummary,
  },
}
const posted = (server: ReturnType<typeof mockServer>, path: string) => server.calls.filter((c) => c.method === 'POST' && c.path === path)

const originals = new Map<string, unknown>()
function stubGlobal(key: string, value: unknown) {
  if (!originals.has(key)) originals.set(key, (window as unknown as Record<string, unknown>)[key])
  Object.defineProperty(window, key, { value, configurable: true, writable: true })
}

function stubSpeech() {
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
  stubGlobal('SpeechSynthesisUtterance', U)
  stubGlobal('speechSynthesis', { getVoices: () => [], speak: (u: U) => setTimeout(() => u.onend?.(), 0), cancel: () => undefined, addEventListener: () => undefined })
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  window.localStorage.clear()
})
afterEach(() => {
  // Not vi.unstubAllGlobals(): it would also remove the fetch mock the test setup installed.
  for (const [key, value] of originals) Object.defineProperty(window, key, { value, configurable: true, writable: true })
  originals.clear()
})

describe('Spelling practice list', () => {
  it('shows one card per game (no weak-spots game) with the last result, each linking to its overview', async () => {
    mockServer({ ...base, [`GET ${S}/stats`]: { body: { data: stats } } })
    renderApp('/dashboard/practice/spelling')
    expect(await screen.findByRole('heading', { level: 1, name: 'Spelling practice' }, wait)).toBeInTheDocument()
    const phone = await screen.findByRole('link', { name: 'Phone numbers' }, wait)
    expect(phone).toHaveAttribute('href', '/dashboard/practice/spelling/phone')
    const cards = document.querySelectorAll('article.practice-card')
    expect(cards).toHaveLength(6)
    const card = phone.closest('article') as HTMLElement
    expect(card).toHaveTextContent('Last time 80%')
    expect(card).toHaveTextContent('Level 3')
    expect(card.querySelector('svg.practice-card__art')).not.toBeNull()
    expect(screen.getAllByText('Not played yet')).toHaveLength(5)
    expect(screen.queryByText(/weak spots/i)).not.toBeInTheDocument()
    expect(document.querySelector('img.vr-banner__art')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Continue: Phone numbers' })).toHaveAttribute('href', '/dashboard/practice/spelling/phone')
  })

  it('is reached from the practice hub card', async () => {
    mockServer({ ...base, [`GET ${S}/stats`]: { body: { data: stats } }, [`GET ${V}/my-words`]: { body: { data: [], meta: { current_page: 1, per_page: 1, total: 0, last_page: 1 }, counts: { NEW: 0, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 0, leech: 0, suspended: 0, due: 0 } } } })
    renderApp('/dashboard/practice')
    const card = (await screen.findByRole('link', { name: 'Spelling practice' }, wait)) as HTMLElement
    expect(card).toHaveAttribute('href', '/dashboard/practice/spelling')
  })
})

describe('Spelling game overview', () => {
  it('defaults to the tracked level and starts a session with the chosen settings', async () => {
    const server = mockServer({
      ...base,
      [`GET ${S}/stats`]: { body: { data: stats } },
      [`POST ${S}/sessions`]: { status: 201, body: { data: session([item(1)]) } },
      [`GET ${S}/sessions/L1`]: { body: { data: session([item(1)]) } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/spelling/phone')
    expect(await screen.findByRole('heading', { level: 1, name: 'Phone numbers' }, wait)).toBeInTheDocument()
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Level' })).getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'true'), wait)
    expect(await screen.findByText('Best score')).toBeInTheDocument()
    const count = within(screen.getByRole('group', { name: 'Items' }))
    await user.click(count.getByRole('button', { name: '5' }))
    await user.click(within(screen.getByRole('group', { name: 'Level' })).getByRole('button', { name: '4' }))
    await user.click(screen.getByRole('button', { name: 'Start' }))
    await waitFor(() => expect(posted(server, `${S}/sessions`)).toHaveLength(1), wait)
    expect(posted(server, `${S}/sessions`)[0].body).toEqual({ category: 'PHONE', level: 4, accent: 'en-AU', item_count: 5 })
    expect(await screen.findByRole('textbox', { name: 'Phone number' }, wait)).toBeInTheDocument()
  })

  it('starts from the item count chosen in Settings', async () => {
    window.localStorage.setItem('practice.spellCount', '15')
    mockServer({ ...base, [`GET ${S}/stats`]: { body: { data: stats } } })
    renderApp('/dashboard/practice/spelling/phone')
    expect(await screen.findByRole('heading', { level: 1, name: 'Phone numbers' }, wait)).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Items' })).getByRole('button', { name: '15' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('explains all levels in a small panel behind the question-mark button, with no hint line or sound note', async () => {
    mockServer({ ...base, [`GET ${S}/stats`]: { body: { data: stats } } })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/spelling/phone')
    await screen.findByRole('heading', { level: 1, name: 'Phone numbers' }, wait)
    expect(screen.queryByText(/Suggested from your results/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Level 1:/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'What the levels mean' }))
    expect(screen.getByText(/Level 1:/)).toBeInTheDocument()
    expect(screen.getByText(/Level 5:/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByText(/Level 1:/)).not.toBeInTheDocument()
    expect(document.querySelector('header.sp-banner--tint')).not.toBeNull()
  })

  it('goes back to the list for an unknown game', async () => {
    mockServer({ ...base, [`GET ${S}/stats`]: { body: { data: stats } } })
    renderApp('/dashboard/practice/spelling/nope')
    expect(await screen.findByRole('heading', { level: 1, name: 'Spelling practice' }, wait)).toBeInTheDocument()
  })
})

describe('Spelling full-screen play', () => {
  it('plays an item, sends plays, response time and the hint flag, shows the result bar and then the results', async () => {
    stubSpeech()
    const server = mockServer({
      ...base,
      [`GET ${S}/stats`]: { body: { data: stats } },
      [`GET ${S}/sessions/L1`]: { body: { data: session([item(1)]) } },
      [`POST ${S}/sessions/L1/answer`]: result(),
      [`POST ${S}/sessions/L1/finish`]: summary,
    })
    const user = userEvent.setup()
    renderApp('/practice/spelling/L1')
    await user.click(await screen.findByRole('button', { name: 'Play' }, wait))
    await user.click(screen.getByRole('button', { name: 'Show transcript' }))
    expect(screen.getByText('double seven')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Phone number' }), '77')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('Correct! Nice one!', undefined, wait)).toBeInTheDocument()
    const body = posted(server, `${S}/sessions/L1/answer`)[0].body as Record<string, unknown>
    expect(body).toMatchObject({ position: 1, answer: '77', plays: 1, assisted: true })
    expect(typeof body.response_ms).toBe('number')
    await user.click(screen.getByRole('button', { name: 'See results' }))
    expect(await screen.findByRole('heading', { level: 1 }, wait)).toBeInTheDocument()
    expect(await screen.findByText('Longest run of right answers')).toBeInTheDocument()
    expect(screen.getByText('Transcript used')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Back to this game' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All games' })).toHaveAttribute('href', '/dashboard/practice/spelling')
  })

  it('Skip sends an empty answer, shows the correct answer without a skipped message', async () => {
    stubSpeech()
    const server = mockServer({
      ...base,
      [`GET ${S}/stats`]: { body: { data: stats } },
      [`GET ${S}/sessions/L1`]: { body: { data: session([item(1)]) } },
      [`POST ${S}/sessions/L1/answer`]: result({ correct: false, expected: '77', explanation: 'server text, English only' }),
    })
    const user = userEvent.setup()
    renderApp('/practice/spelling/L1')
    await user.click(await screen.findByRole('button', { name: 'Skip' }, wait))
    await waitFor(() => expect(posted(server, `${S}/sessions/L1/answer`)).toHaveLength(1), wait)
    expect(screen.queryByText(/Skipped\./)).not.toBeInTheDocument()
    expect(await screen.findByText('Answer:', { exact: false }, wait)).toBeInTheDocument()
    // The note comes from the dictionary, not from the server's English sentence.
    expect(screen.getByText('No answer was given.')).toBeInTheDocument()
    expect(screen.queryByText('server text, English only')).not.toBeInTheDocument()
    expect(posted(server, `${S}/sessions/L1/answer`)[0].body).toMatchObject({ position: 1, answer: '' })
    expect(screen.queryByRole('button', { name: 'Replay slowly' })).not.toBeInTheDocument()
    // A skipped item is not shown again: Continue ends the round.
    expect(screen.getByRole('button', { name: 'See results' })).toBeInTheDocument()
  })

  it('a wrong item comes back after the scored items, is checked as a retry (not scored) and ends the round when right', async () => {
    stubSpeech()
    let calls = 0
    const server = mockServer({
      ...base,
      [`GET ${S}/stats`]: { body: { data: stats } },
      [`GET ${S}/sessions/L1`]: { body: { data: session([item(1)]) } },
      [`POST ${S}/sessions/L1/answer`]: () => (++calls === 1 ? result({ correct: false, expected: '77' }) : result({ correct: true, expected: '77', recorded: false })),
      [`POST ${S}/sessions/L1/finish`]: summary,
    })
    const user = userEvent.setup()
    renderApp('/practice/spelling/L1')
    await user.type(await screen.findByRole('textbox', { name: 'Phone number' }, wait), '99')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText(/Oops|No worries|Almost there/, undefined, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    // The only scored item is used up, so the missed one is shown again at once, with an empty field.
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Phone number' })).toHaveValue(''), wait)
    await user.type(screen.getByRole('textbox', { name: 'Phone number' }), '77')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await screen.findByText(/Correct|There you go|Yes!/, undefined, wait)
    const bodies = posted(server, `${S}/sessions/L1/answer`).map((c) => c.body as Record<string, unknown>)
    expect(bodies[0].retry).toBeUndefined()
    expect(bodies[1]).toMatchObject({ position: 1, answer: '77', retry: true })
    await user.click(screen.getByRole('button', { name: 'See results' }))
    expect(await screen.findByText('Longest run of right answers', undefined, wait)).toBeInTheDocument()
  })

  it('says a session has expired and links back to its game', async () => {
    mockServer({ ...base, [`GET ${S}/sessions/L1`]: { body: { data: { ...session([item(1)]), status: 'EXPIRED' } } } })
    renderApp('/practice/spelling/L1')
    expect(await screen.findByText('This session has expired', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to this game' })).toHaveAttribute('href', '/dashboard/practice/spelling/phone')
  })
})

describe('Spelling mistakes in past mistakes', () => {
  const mistakes = { body: { count: 2, data: [
    { id: 1, category: 'PHONE', level: 2, expected: '77 0', miss_count: 3, last_missed_at: '2026-12-08T10:00:00Z' },
    { id: 2, category: 'NAME', level: 1, expected: 'Smith', miss_count: 1, last_missed_at: '2026-12-08T09:00:00Z' },
  ] } }
  const words = { body: { data: [], meta: { current_page: 1, per_page: 20, total: 0, last_page: 1 }, counts: { NEW: 0, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 0, leech: 0, suspended: 0, due: 0 } } }

  it('lists the missed items and starts a practice session over them', async () => {
    const server = mockServer({
      ...base,
      [`GET ${V}/my-words`]: words,
      [`GET ${S}/mistakes`]: mistakes,
      [`POST ${S}/mistakes/sessions`]: { status: 201, body: { data: { ...session([item(1)]), category: 'WEAK_SPOTS' } } },
      [`GET ${S}/sessions/L1`]: { body: { data: { ...session([item(1)]), category: 'WEAK_SPOTS' } } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/review')
    expect(await screen.findByText('Spelling mistakes', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('77 0')).toBeInTheDocument()
    expect(screen.getByText(/missed 3x/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Practise them' }))
    await waitFor(() => expect(posted(server, `${S}/mistakes/sessions`)).toHaveLength(1), wait)
    expect(posted(server, `${S}/mistakes/sessions`)[0].body).toEqual({ accent: 'en-AU' })
    expect(await screen.findByRole('textbox', { name: 'Phone number' }, wait)).toBeInTheDocument()
  })

  it('is its own block next to the words block, with the title and button outside the cards', async () => {
    mockServer({ ...base, [`GET ${V}/my-words`]: words, [`GET ${S}/mistakes`]: mistakes })
    renderApp('/dashboard/practice/vocabulary/review')
    const title = await screen.findByRole('heading', { level: 2, name: 'Spelling mistakes' }, wait)
    const wordsCard = document.querySelector('section.vr-card[aria-label="Words you got wrong"]') as HTMLElement
    expect(wordsCard).not.toBeNull()
    expect(wordsCard).not.toContainElement(title)
    expect(wordsCard).not.toContainElement(screen.getByRole('button', { name: 'Practise them' }))
    for (const card of document.querySelectorAll('.vr-card')) {
      expect(card).not.toContainElement(title)
      expect(card).not.toContainElement(screen.getByRole('button', { name: 'Practise them' }))
    }
    expect(screen.getByText('77 0').closest('.vr-card')).not.toBe(wordsCard)
  })

  it('shows nothing about spelling when there are no mistakes', async () => {
    mockServer({ ...base, [`GET ${V}/my-words`]: words, [`GET ${S}/mistakes`]: { body: { count: 0, data: [] } } })
    renderApp('/dashboard/practice/vocabulary/review')
    await screen.findByRole('heading', { level: 1 }, wait)
    expect(screen.queryByText('Spelling mistakes')).not.toBeInTheDocument()
  })
})
