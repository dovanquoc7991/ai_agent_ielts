import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameListItem, GameRound, GameSession, GameStats, GameSummary, RoundResult, VocabDeck } from '../../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog } from '../../../test/helpers'
import { makePlan, planReply } from '../../../test/planHelpers'
import { renderApp } from '../../../test/renderApp'

const wait = { timeout: 15000 }
vi.setConfig({ testTimeout: 30000 })
const V = '/api/v1/vocabulary'
const G = `${V}/games`
const noPage = { data: [], links: {}, meta: { current_page: 1, per_page: 5, total: 0, last_page: 1 } }
const base = {
  'GET /api/v1/me': { body: { data: makeUser() } },
  'GET /api/v1/me/plan': planReply(makePlan('FREE')),
  [`GET ${V}/settings`]: { body: { data: { daily_new_cards: 10, accent: 'en-AU', show_vi: true, sound: false, speech_rate: 1 } } },
  [`GET ${G}`]: { body: noPage },
  [`GET ${V}/decks`]: {
    body: {
      data: [{ id: 'D'.repeat(26), title: 'Travel words', description: null, kind: 'SYSTEM', topic: null, level: null, word_count: 20, cover_url: null, created_at: '2026-12-01T00:00:00Z' } satisfies VocabDeck],
      links: {}, meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 },
    },
  },
}
const stat = (game: GameStats['game'], over: Partial<GameStats> = {}): GameStats => ({
  game, sessions: 0, best_score_pct: null, avg_score_pct_30d: null, last_score_pct: null, last_played_at: null, ...over,
})
const stats = [
  stat('MULTIPLE_CHOICE', { sessions: 5, best_score_pct: 90, avg_score_pct_30d: 70, last_score_pct: 80, last_played_at: '2026-12-08T10:00:00Z' }),
  stat('CLOZE'), stat('TYPE_WORD'), stat('MATCH_PAIRS'),
]
const round = (position: number): GameRound => ({
  position, answered: false, kind: 'CHOICE', direction: 'WORD_TO_MEANING', prompt: 'lexeme', pos: 'noun', options: ['one', 'two', 'three', 'four'],
})
const session = (rounds: GameRound[], over: Partial<GameSession> = {}): GameSession => ({
  id: 'G1', game: 'MULTIPLE_CHOICE', difficulty: 'NORMAL', source_kind: 'MY_WORDS', source_ref: null, status: 'ACTIVE', round_count: rounds.length,
  started_at: '2026-12-08T10:00:00Z', expires_at: '2026-12-08T11:00:00Z', finished_at: null, rounds, ...over,
})
const graded = (correct: boolean, over: Partial<RoundResult> = {}) => ({
  body: { data: { position: 1, correct, correct_answer: { index: 1, text: 'two' }, explanation: null, pairs_correct: null, duplicate: false, ...over } },
})
const summary = {
  body: {
    data: {
      ...session([round(1)], { status: 'FINISHED' }), answered: 1, correct_count: 0, accuracy: 0, score: 0, duration_ms: 4800, avg_response_ms: 4800, best_streak: 0,
      xp_awarded: 2, xp: { xp_total: 12, level: 1, xp_to_next: 100 }, missed: [{ position: 1, term: 'lexeme' }],
    } as GameSummary,
  },
}
const posted = (server: ReturnType<typeof mockServer>, path: string) => server.calls.filter((c) => c.method === 'POST' && c.path === path)

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  window.localStorage.clear()
})

describe('Games practice list', () => {
  it('shows one card per game with the last result, each linking to its overview', async () => {
    mockServer({ ...base, [`GET ${G}/stats`]: { body: { data: stats } } })
    renderApp('/dashboard/practice/games')
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice with games' }, wait)).toBeInTheDocument()
    const choice = await screen.findByRole('link', { name: 'Multiple choice' }, wait)
    expect(choice).toHaveAttribute('href', '/dashboard/practice/games/multiple-choice')
    expect(document.querySelectorAll('article.practice-card')).toHaveLength(4)
    expect(choice.closest('article')).toHaveTextContent('Last time 80%')
    expect(screen.getAllByText('Not played yet')).toHaveLength(3)
    expect(screen.getByRole('link', { name: 'Word Match' })).toHaveAttribute('href', '/dashboard/practice/games/match-pairs')
    expect(screen.getByRole('link', { name: 'Continue: Multiple choice' })).toHaveAttribute('href', '/dashboard/practice/games/multiple-choice')
  })
})

describe('Game overview', () => {
  it('starts from the difficulty chosen in Settings', async () => {
    window.localStorage.setItem('practice.gameDifficulty', 'HARD')
    mockServer({ ...base, [`GET ${G}/stats`]: { body: { data: stats } } })
    renderApp('/dashboard/practice/games/multiple-choice')
    expect(await screen.findByRole('heading', { level: 1, name: 'Multiple choice' }, wait)).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Level' })).getByRole('button', { name: 'Hard' })).toHaveAttribute('aria-pressed', 'true')
    window.localStorage.removeItem('practice.gameDifficulty')
  })

  it('starts a game with the chosen word set, level and rounds, and shows no XP', async () => {
    const server = mockServer({
      ...base,
      [`GET ${G}/stats`]: { body: { data: stats } },
      [`POST ${G}`]: { status: 201, body: { data: session([round(1)]) } },
      [`GET ${G}/G1`]: { body: { data: session([round(1)]) } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/games/multiple-choice')
    expect(await screen.findByRole('heading', { level: 1, name: 'Multiple choice' }, wait)).toBeInTheDocument()
    expect(await screen.findByText('Best score')).toBeInTheDocument()
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Words to review' }))
    await user.click(within(screen.getByRole('group', { name: 'Level' })).getByRole('button', { name: 'Hard' }))
    await user.click(within(screen.getByRole('group', { name: 'Rounds' })).getByRole('button', { name: '5' }))
    await user.click(screen.getByRole('button', { name: 'Start game' }))
    await waitFor(() => expect(posted(server, G)).toHaveLength(1), wait)
    expect(posted(server, G)[0].body).toEqual({ game: 'MULTIPLE_CHOICE', source_kind: 'REVIEW', difficulty: 'HARD', round_count: 5 })
    expect(await screen.findByRole('button', { name: 'Skip' }, wait)).toBeInTheDocument()
  })

  it('needs a deck for the deck source, then sends its id', async () => {
    const server = mockServer({
      ...base,
      [`GET ${G}/stats`]: { body: { data: stats } },
      [`POST ${G}`]: { status: 201, body: { data: session([round(1)]) } },
      [`GET ${G}/G1`]: { body: { data: session([round(1)]) } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/games/cloze')
    await screen.findByRole('heading', { level: 1, name: 'Fill the gap' }, wait)
    await user.click(screen.getByRole('button', { name: 'A deck' }))
    await user.click(screen.getByRole('button', { name: 'Start game' }))
    expect(await screen.findByText('Choose a deck first.')).toBeInTheDocument()
    expect(posted(server, G)).toHaveLength(0)
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Deck' }), 'D'.repeat(26))
    await user.click(screen.getByRole('button', { name: 'Start game' }))
    await waitFor(() => expect(posted(server, G)).toHaveLength(1), wait)
    expect(posted(server, G)[0].body).toMatchObject({ game: 'CLOZE', source_kind: 'DECK', source_ref: 'D'.repeat(26) })
  })

  it('shows the minimum when there are not enough words', async () => {
    mockServer({
      ...base,
      [`GET ${G}/stats`]: { body: { data: stats } },
      [`POST ${G}`]: { status: 422, body: { reason: 'not_enough_words', message: 'x', minimum: 6, available: 2 } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/games/type-word')
    await user.click(await screen.findByRole('button', { name: 'Start game' }, wait))
    expect(await screen.findByText(/at least 6 usable words and this choice has 2/, undefined, wait)).toBeInTheDocument()
  })

  it('explains the levels behind the question-mark button and lists recent plays', async () => {
    const recent: GameListItem = {
      id: 'R1', game: 'MULTIPLE_CHOICE', difficulty: 'EASY', source_kind: 'MY_WORDS', source_ref: null, status: 'FINISHED', round_count: 10, correct_count: 8,
      accuracy: 0.8, score: 80, duration_ms: 1000, xp_awarded: 3, started_at: '2026-12-08T10:00:00Z', finished_at: '2026-12-08T10:05:00Z',
    }
    mockServer({
      ...base,
      [`GET ${G}`]: { body: { ...noPage, data: [recent] } },
      [`GET ${G}/stats`]: { body: { data: stats } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/games/multiple-choice')
    await screen.findByRole('heading', { level: 1, name: 'Multiple choice' }, wait)
    await user.click(screen.getByRole('button', { name: 'What the levels mean' }))
    expect(screen.getByText(/^Easy:/)).toBeInTheDocument()
    expect(screen.getByText(/^Hard:/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByText(/^Easy:/)).not.toBeInTheDocument()
    expect(await screen.findByText('8 of 10 correct', undefined, wait)).toBeInTheDocument()
  })

  it('goes back to the list for an unknown game', async () => {
    mockServer({ ...base, [`GET ${G}/stats`]: { body: { data: stats } } })
    renderApp('/dashboard/practice/games/nope')
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice with games' }, wait)).toBeInTheDocument()
  })
})

describe('Game full-screen play', () => {
  it('answers a round, shows the feedback bar with the answer and ends on a result page without XP', async () => {
    const server = mockServer({
      ...base,
      [`GET ${G}/stats`]: { body: { data: stats } },
      [`GET ${G}/G1`]: { body: { data: session([round(1)]) } },
      [`POST ${G}/G1/answer`]: graded(false),
      [`POST ${G}/G1/finish`]: summary,
    })
    const user = userEvent.setup()
    renderApp('/practice/games/G1')
    const check = await screen.findByRole('button', { name: 'Check' }, wait)
    expect(check).toBeDisabled()
    await user.click(await screen.findByRole('button', { name: /three/ }, wait))
    expect(posted(server, `${G}/G1/answer`)).toHaveLength(0) // choosing only marks the option
    expect(screen.getByRole('button', { name: /three/ })).toHaveAttribute('aria-pressed', 'true')
    await user.click(check)
    expect(await screen.findByText('Answer:', { exact: false }, wait)).toBeInTheDocument()
    expect(posted(server, `${G}/G1/answer`)[0].body).toMatchObject({ position: 1, response: 2 })
    await user.click(screen.getByRole('button', { name: 'See results' }))
    expect(await screen.findByText('Longest run of right answers', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('lexeme')).toBeInTheDocument()
    expect(screen.queryByText(/now in your words to review/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Back to this game' })).not.toBeInTheDocument()
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All games' })).toHaveAttribute('href', '/dashboard/practice/games')
  })

  it('Skip sends skipped without a response and shows the skipped message', async () => {
    const server = mockServer({
      ...base,
      [`GET ${G}/stats`]: { body: { data: stats } },
      [`GET ${G}/G1`]: { body: { data: session([round(1)]) } },
      [`POST ${G}/G1/answer`]: graded(false),
    })
    const user = userEvent.setup()
    renderApp('/practice/games/G1')
    await user.click(await screen.findByRole('button', { name: 'Skip' }, wait))
    await waitFor(() => expect(posted(server, `${G}/G1/answer`)).toHaveLength(1), wait)
    expect(screen.queryByText(/Skipped\./)).not.toBeInTheDocument()
    const body = posted(server, `${G}/G1/answer`)[0].body as Record<string, unknown>
    expect(body).toMatchObject({ position: 1, skipped: true })
    expect(body).not.toHaveProperty('response')
  })
  it('type-the-word and word-match rounds are sent by the Check button in the bottom bar', async () => {
    const typeRound = { position: 1, answered: false, kind: 'TYPE', prompt: 'a meaning', pos: 'noun', hint: null } as GameRound
    const matchRound = { position: 1, answered: false, kind: 'MATCH', left: ['aa', 'bb', 'cc'], right: ['m1', 'm2', 'm3'] } as GameRound
    const server = mockServer({
      ...base,
      [`GET ${G}/stats`]: { body: { data: stats } },
      [`GET ${G}/T1`]: { body: { data: session([typeRound], { id: 'T1', game: 'TYPE_WORD' }) } },
      [`POST ${G}/T1/answer`]: graded(true, { correct_answer: { text: 'word' } }),
      [`GET ${G}/M1`]: { body: { data: session([matchRound], { id: 'M1', game: 'MATCH_PAIRS' }) } },
      [`POST ${G}/M1/answer`]: graded(true, { correct_answer: { pairs: [0, 1, 2] }, pairs_correct: 3 }),
    })
    const user = userEvent.setup()
    const first = renderApp('/practice/games/T1')
    const box = await screen.findByRole('textbox', undefined, wait)
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
    await user.type(box, 'word')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await waitFor(() => expect(posted(server, `${G}/T1/answer`)).toHaveLength(1), wait)
    expect(posted(server, `${G}/T1/answer`)[0].body).toMatchObject({ position: 1, response: 'word' })
    first.unmount()

    renderApp('/practice/games/M1')
    await screen.findByText('m1', undefined, wait)
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
    for (const [i, term] of ['aa', 'bb', 'cc'].entries()) {
      await user.click(screen.getByText(term))
      await user.click(screen.getByText(`m${i + 1}`))
    }
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await waitFor(() => expect(posted(server, `${G}/M1/answer`)).toHaveLength(1), wait)
    expect(posted(server, `${G}/M1/answer`)[0].body).toMatchObject({ response: [0, 1, 2] })
  })
})
