import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Achievements, SpellSession, SpellWeakSpots, VocabProgress } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { makeAttempt, makeContent, NOW } from '../exam-player/examFixtures'

const wait = { timeout: 5000 }
const V = '/api/v1/vocabulary'
const S = `${V}/spelling`
const settings = { daily_new_cards: 10, accent: 'en-AU', show_vi: true, sound: false, speech_rate: 1 }
const base = { 'GET /api/v1/me': { body: { data: makeUser() } }, [`GET ${V}/settings`]: { body: { data: settings } } }
const posted = (server: ReturnType<typeof mockServer>, path: string) => server.calls.filter((c) => c.method === 'POST' && c.path === path)

const gamification = {
  body: {
    data: {
      xp_total: 10, level: 1, xp_to_next: 90,
      today: { date: '2026-12-08', xp: 0, reviews: 0, game_rounds: 0, goal_met: false, caps: { review: { earned: 0, cap: 100 }, game: { earned: 0, cap: 100 } } },
      streak: { current: 0, longest: 0, freezes_available: 0 },
      games: { plan: 'FREE', games_per_day: 5, used_today: 0, remaining: 5, resets_at: '2026-12-09T00:00:00Z' },
      lab: { plan: 'FREE', lab_sessions_per_day: 5, used_today: 0, remaining: 5, resets_at: '2026-12-09T00:00:00Z' },
    },
  },
}
const weak = (over: Partial<SpellWeakSpots> = {}) => ({
  body: {
    data: {
      pairs: [{ kind: 'LETTER', expected: 'B', actual: 'D', count: 4, last_at: '2026-12-08T10:00:00Z' }],
      levels: [{ category: 'PHONE', level: 3, recent_pct: 82 }],
      suggested: { category: 'WEAK_SPOTS', level: 3, accent: 'en-GB', item_count: 10, adaptive: true },
      ...over,
    } satisfies SpellWeakSpots,
  },
})
const history = { body: { data: [], links: {}, meta: { current_page: 1, per_page: 5, total: 0, last_page: 1 } } }
const session = (over: Partial<SpellSession> = {}): SpellSession => ({
  id: 'L1', mode: 'TRAINING', category: 'WEAK_SPOTS', level: 3, accent: 'en-GB', status: 'ACTIVE', item_count: 1, correct_count: null, score_pct: null,
  audio: { kind: 'synth' }, adaptive: { weak_items: 6 }, started_at: '2026-12-08T10:00:00Z', expires_at: '2026-12-08T11:00:00Z', submitted_at: null,
  items: [{ position: 1, category: 'EMAIL_WEB', label: 'Email address', input_hint: 'text', max_plays: null, script: { v: 1, locale: 'en-GB', tokens: [] }, utterances: [{ text: 'beth at example dot com', pause_ms: 1 }], answered: false }],
  ...over,
})
const hub = (extra: Parameters<typeof mockServer>[0] = {}) =>
  mockServer({ ...base, [`GET ${V}/gamification`]: gamification, [`GET ${S}/weak-spots`]: weak(), [`GET ${S}/sessions`]: history, ...extra })

const achievements = (over: Partial<Achievements['quests']> = {}, badges?: Achievements['badges']): { body: { data: Achievements } } => ({
  body: {
    data: {
      badges: badges ?? [
        { key: 'first_review', target: 1, progress: 1, earned: true, awarded_at: '2026-12-01T10:00:00Z' },
        { key: 'words_50', target: 50, progress: 20, earned: false, awarded_at: null },
      ],
      quests: {
        date: '2026-12-08',
        items: [
          { key: 'review_10', event: 'review', target: 10, progress: 4, completed: false, completed_at: null, xp: 10 },
          { key: 'play_game', event: 'game', target: 1, progress: 0, completed: false, completed_at: null, xp: 10 },
          { key: 'spelling_session', event: 'lab', target: 1, progress: 0, completed: false, completed_at: null, xp: 10 },
        ],
        ...over,
      },
    },
  },
})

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

describe('Spelling lab: new categories and adaptive practice', () => {
  it('starts a DATE_TIME session from the hub', async () => {
    const server = hub({ [`POST ${S}/sessions`]: { status: 201, body: { data: session({ category: 'DATE_TIME' }) } }, [`GET ${S}/sessions/L1`]: { body: { data: session() } } })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling')
    await user.click(await screen.findByRole('radio', { name: 'Dates and times' }, wait))
    await user.click(screen.getByRole('button', { name: 'Start' }))
    await waitFor(() => expect(posted(server, `${S}/sessions`)).toHaveLength(1))
    expect(posted(server, `${S}/sessions`)[0].body).toMatchObject({ category: 'DATE_TIME', level: 1, accent: 'en-AU' })
  })

  it('shows the adaptive card from `suggested` and posts its values as they are', async () => {
    const server = hub({ [`POST ${S}/sessions`]: { status: 201, body: { data: session() } }, [`GET ${S}/sessions/L1`]: { body: { data: session() } } })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling')
    const card = await screen.findByRole('region', { name: 'Practise my weak spots' }, wait)
    expect(card).toHaveTextContent('A 10-item session at level 3')
    await user.click(within(card).getByRole('button', { name: 'Start practising' }))
    expect(await screen.findByText('6 of 1 items are built around your weak spots.', undefined, wait)).toBeInTheDocument()
    expect(posted(server, `${S}/sessions`)[0].body).toEqual({ category: 'WEAK_SPOTS', level: 3, accent: 'en-GB', item_count: 10 })
    // The EMAIL_WEB item is free text: no capitals, its own hint.
    expect(screen.getByRole('textbox', { name: /Email address/ })).toHaveAttribute('autocapitalize', 'off')
    expect(screen.getByRole('textbox', { name: /Email address/ })).toHaveAccessibleDescription(/Do not type the words/)
  })

  it('the weak-spots panel links to the same practice', async () => {
    const server = hub({ [`POST ${S}/sessions`]: { status: 201, body: { data: session() } }, [`GET ${S}/sessions/L1`]: { body: { data: session() } } })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling')
    await user.click(await screen.findByRole('button', { name: 'Practise my weak spots' }, wait))
    await waitFor(() => expect(posted(server, `${S}/sessions`)).toHaveLength(1))
    expect(posted(server, `${S}/sessions`)[0].body).toMatchObject({ category: 'WEAK_SPOTS' })
  })

  it('without confusion data it shows a fallback message and no start button', async () => {
    hub({ [`GET ${S}/weak-spots`]: weak({ pairs: [], suggested: { category: 'ALPHABET', level: 1, accent: 'en-GB', item_count: 10, adaptive: false } }) })
    renderApp('/dashboard/vocabulary/spelling')
    const card = await screen.findByRole('region', { name: 'Practise my weak spots' }, wait)
    expect(card).toHaveTextContent('Do a few sessions first')
    expect(within(card).queryByRole('button')).toBeNull()
  })

  it('preselects the category and level from the query string', async () => {
    hub()
    renderApp('/dashboard/vocabulary/spelling?category=NAME&level=2')
    expect(await screen.findByRole('radio', { name: 'Names' }, wait)).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Level 2' })).toBeChecked()
  })
})

describe('Achievements', () => {
  it('lists today quests with progress and XP, and badges earned or still in progress', async () => {
    mockServer({ ...base, [`GET ${V}/achievements`]: achievements() })
    renderApp('/dashboard/vocabulary/achievements')
    expect(await screen.findByRole('heading', { level: 1, name: 'Achievements' }, wait)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Vocabulary sections' })
    expect(within(nav).getByRole('link', { name: 'Achievements' })).toHaveAttribute('aria-current', 'page')
    const quests = await screen.findByRole('list', { name: "Today's quests" }, wait)
    const review = within(quests).getAllByRole('listitem')[0]
    expect(review).toHaveTextContent('Review 10 words')
    expect(review).toHaveTextContent('+10 XP')
    expect(review).toHaveTextContent('4 of 10')
    expect(within(review).getByRole('progressbar', { name: 'Review 10 words' })).toHaveAttribute('value', '4')
    const badges = screen.getByRole('list', { name: 'Badges' })
    expect(within(badges).getAllByRole('listitem')[0]).toHaveTextContent('Earned')
    expect(within(badges).getAllByRole('listitem')[1]).toHaveTextContent('20 of 50')
    expect(screen.getByText('1 of 2 badges collected')).toBeInTheDocument()
  })

  it('shows an error with a retry when the request fails', async () => {
    mockServer({ ...base, [`GET ${V}/achievements`]: { status: 500, body: { message: 'x' } } })
    renderApp('/dashboard/vocabulary/achievements')
    expect(await screen.findByRole('button', { name: /try again|retry/i }, wait)).toBeInTheDocument()
  })

  it('announces a completed quest (polite, dismissible) after finishing a lab session', async () => {
    const speaking = session({ items: [{ ...session().items[0], category: 'PHONE', input_hint: 'digits', label: 'Phone number' }] })
    let finished = false
    mockServer({
      ...base,
      [`GET ${V}/gamification`]: gamification,
      [`GET ${V}/achievements`]: () =>
        achievements(
          finished ? { items: [{ key: 'spelling_session', event: 'lab', target: 1, progress: 1, completed: true, completed_at: NOW, xp: 10 }] } : { items: [{ key: 'spelling_session', event: 'lab', target: 1, progress: 0, completed: false, completed_at: null, xp: 10 }] },
        ),
      [`GET ${S}/sessions/L1`]: { body: { data: speaking } },
      [`POST ${S}/sessions/L1/answer`]: { body: { data: { position: 1, recorded: true, correct: true, expected: '770', diff: [], error_tags: [], explanation: null, duplicate: false } } },
      [`POST ${S}/sessions/L1/finish`]: () => {
        finished = true
        return {
          body: { data: { ...speaking, status: 'SUBMITTED', correct_count: 1, score_pct: 100, answered: 1, per_category: [], confusions: [], xp_awarded: 7, xp: { xp_total: 17, level: 1, xp_to_next: 83 }, results: [] } },
        }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/spelling/L1')
    await user.type(await screen.findByRole('textbox', { name: /Phone number/ }, wait), '770{Enter}')
    await user.click(await screen.findByRole('button', { name: 'See results' }, wait))
    const notice = await screen.findByText('Quest complete: Spelling lab session +10 XP', undefined, wait)
    expect(notice.closest('[aria-live="polite"]')).not.toBeNull()
  })
})

describe('Progress analytics', () => {
  const progress: VocabProgress = {
    timezone: 'UTC', today: '2026-12-08', words: { NEW: 3, LEARNING: 4, REVIEWING: 2, MASTERED: 1, total: 10, leech: 0, suspended: 0 },
    due_today: 0, goal: { daily_new_cards: 10, new_today: 0, reviewed_today: 0, met_today: false }, streak: { current: 0, longest: 0, freezes_available: 0 },
    xp: { xp_total: 0, level: 1, xp_to_next: 100, today: 0 }, last_14_days: [], accuracy_14d: null, forecast_7d: [],
  }
  it('shows retention, words learned this week and lab accuracy per category', async () => {
    mockServer({
      ...base,
      [`GET ${V}/progress`]: {
        body: { data: { ...progress, retention: { days: 30, min_box: 3, reviews: 12, rate: 0.8333 }, words_learned_7d: 6, lab_accuracy_30d: [{ category: 'EMAIL_WEB', answered: 4, correct: 3, accuracy: 0.75 }] } },
      },
    })
    renderApp('/dashboard/vocabulary/progress')
    expect(await screen.findByText('83%', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Words learned this week')).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Spelling lab accuracy (30 days)' })
    expect(within(table).getByRole('row', { name: /Emails and websites/ })).toHaveTextContent('75%')
  })

  it('handles missing and null fields', async () => {
    mockServer({ ...base, [`GET ${V}/progress`]: { body: { data: { ...progress, retention: { days: 30, min_box: 3, reviews: 0, rate: null } } } } })
    renderApp('/dashboard/vocabulary/progress')
    expect(await screen.findByText('Not enough reviews of well-known words yet', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByText('Words learned this week')).toBeNull()
    expect(screen.queryByRole('table', { name: /Spelling lab accuracy/ })).toBeNull()
  })
})

describe('Listening result: save words and spelling recommendation', () => {
  const RESULT = 'GET /api/v1/attempts/ATT1/result'
  const result = () => {
    const content = makeContent()
    content.sections[0].parts[0].passage!.transcript = 'The woman asked about the accommodation. She wanted a quiet room.'
    return {
      body: {
        data: {
          attempt: { id: 'ATT1', mode: 'PART_TEST', status: 'SUBMITTED', started_at: NOW, submitted_at: NOW, expired_at: null, time_taken_seconds: 600, exam: makeAttempt().exam },
          score: { raw_score: 5, raw_max: 9, percentage: 55.6, source: 'AUTO', status: 'COMPLETE' },
          band: null,
          review: content,
        },
      },
    }
  }
  const select = (text: string) => {
    const p = screen.getByText(/accommodation/)
    const node = p.firstChild as Text
    const start = node.data.indexOf(text)
    const range = document.createRange()
    range.setStart(node, start)
    range.setEnd(node, start + text.length)
    const sel = document.getSelection()!
    sel.removeAllRanges()
    sel.addRange(range)
    act(() => {
      document.dispatchEvent(new Event('selectionchange'))
    })
  }

  it('saves a selected word with its meaning and the attempt as source', async () => {
    const server = mockServer({ ...base, [RESULT]: result(), [`POST ${V}/my-words`]: { status: 201, body: { data: { id: 'W1' }, restored: false } } })
    const user = userEvent.setup()
    renderApp('/dashboard/attempts/ATT1/result')
    await screen.findByText(/accommodation/, undefined, wait)
    expect(screen.queryByRole('button', { name: /Save to my words/ })).toBeNull()
    select('accommodation')
    await user.click(await screen.findByRole('button', { name: /Save to my words/ }))
    await user.click(screen.getByRole('button', { name: 'Save word' }))
    expect(screen.getByText('Enter the meaning.')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /Meaning/ }), 'a place to stay')
    await user.click(screen.getByRole('button', { name: 'Save word' }))
    expect(await screen.findByText('accommodation saved to your words.', undefined, wait)).toBeInTheDocument()
    expect(posted(server, `${V}/my-words`)[0].body).toEqual({
      term: 'accommodation',
      meaning: 'a place to stay',
      source: 'LISTENING',
      source_ref: { attempt_id: 'ATT1', context_sentence: 'The woman asked about the accommodation.' },
    })
  })

  it('tells the learner when the word is already saved (409)', async () => {
    mockServer({ ...base, [RESULT]: result(), [`POST ${V}/my-words`]: { status: 409, body: { message: 'dup', reason: 'already_saved', data: { id: 'W9' } } } })
    const user = userEvent.setup()
    renderApp('/dashboard/attempts/ATT1/result')
    await screen.findByText(/accommodation/, undefined, wait)
    select('quiet room')
    await user.click(await screen.findByRole('button', { name: /Save to my words/ }))
    await user.type(screen.getByRole('textbox', { name: /Meaning/ }), 'calm')
    await user.click(screen.getByRole('button', { name: 'Save word' }))
    expect(await screen.findByText('quiet room is already in your words.', undefined, wait)).toBeInTheDocument()
  })

  it('suggests Spelling lab categories after wrong form-completion answers, with a prefilled link', async () => {
    mockServer({
      ...base,
      [RESULT]: result(),
      [`GET ${S}/recommendations`]: { body: { data: { attempt_id: 'ATT1', form_completion: { total: 3, wrong: 2 }, recommendations: [{ category: 'NAME', level: 2, missed: 1, reason: 'prompt' }] } } },
    })
    renderApp('/dashboard/attempts/ATT1/result')
    const card = await screen.findByRole('region', { name: 'Practise spelling' }, wait)
    expect(card).toHaveTextContent('You missed 2 of 3 form-completion answers')
    expect(within(card).getByRole('link', { name: /Practise Names/ })).toHaveAttribute('href', '/dashboard/vocabulary/spelling?category=NAME&level=2')
  })

  it('shows nothing when there is nothing to suggest or the request fails', async () => {
    mockServer({ ...base, [RESULT]: result(), [`GET ${S}/recommendations`]: { status: 404, body: { message: 'x' } } })
    renderApp('/dashboard/attempts/ATT1/result')
    await screen.findByText(/accommodation/, undefined, wait)
    expect(screen.queryByRole('region', { name: 'Practise spelling' })).toBeNull()
  })
})
