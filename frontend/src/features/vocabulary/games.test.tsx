import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Gamification, GameListItem, GameRound, GameSession, GameSummary, RoundResult, VocabSettings } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makePlan, planReply } from '../../test/planHelpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 5000 }
const V = '/api/v1/vocabulary'
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: false, speech_rate: 1 }
const base = { ...me, 'GET /api/v1/me/plan': planReply(makePlan('FREE')), [`GET ${V}/settings`]: { body: { data: settings } } }

const gamification = (over: Partial<Gamification> = {}): { body: { data: Gamification } } => ({
  body: {
    data: {
      xp_total: 130,
      level: 2,
      xp_to_next: 170,
      today: {
        date: '2026-12-08',
        xp: 12,
        reviews: 4,
        game_rounds: 2,
        goal_met: false,
        caps: { review: { earned: 4, cap: 100 }, game: { earned: 8, cap: 100 } },
      },
      streak: { current: 3, longest: 9, freezes_available: 1 },
      games: { plan: 'FREE', games_per_day: 5, used_today: 2, remaining: 3, resets_at: '2026-12-09T00:00:00Z' },
      ...over,
    },
  },
})

const emptyHistory = { body: { data: [], links: {}, meta: { current_page: 1, per_page: 5, total: 0, last_page: 1 } } }
const history = (rows: Partial<GameListItem>[]) => ({
  body: {
    data: rows.map((r, i) => ({
      id: `H${i}`,
      game: 'MULTIPLE_CHOICE',
      difficulty: 'NORMAL',
      source_kind: 'MY_WORDS',
      source_ref: null,
      status: 'FINISHED',
      round_count: 10,
      correct_count: 8,
      accuracy: 0.8,
      score: 80,
      duration_ms: 1000,
      xp_awarded: 21,
      started_at: '2026-12-08T03:00:00Z',
      finished_at: '2026-12-08T03:05:00Z',
      ...r,
    })),
    links: {},
    meta: { current_page: 1, per_page: 5, total: rows.length, last_page: 1 },
  },
})

const choiceRound = (position: number, over: Partial<GameRound> = {}) =>
  ({ position, kind: 'CHOICE', direction: 'WORD_TO_MEANING', prompt: `word${position}`, pos: 'noun', options: ['opt A', 'opt B', 'opt C', 'opt D'], answered: false, ...over }) as GameRound

const gameSession = (rounds: GameRound[], over: Partial<GameSession> = {}): GameSession => ({
  id: 'G1',
  game: 'MULTIPLE_CHOICE',
  difficulty: 'NORMAL',
  source_kind: 'MY_WORDS',
  source_ref: null,
  status: 'ACTIVE',
  round_count: rounds.length,
  started_at: '2026-12-08T10:00:00Z',
  expires_at: '2026-12-08T11:00:00Z',
  finished_at: null,
  rounds,
  ...over,
})

const graded = (position: number, correct: boolean, extra: Partial<RoundResult> = {}): RoundResult => ({
  position,
  correct,
  correct_answer: { index: 2, text: 'opt C' },
  explanation: `Example sentence ${position}.`,
  pairs_correct: null,
  duplicate: false,
  ...extra,
})

const summary = (over: Partial<GameSummary> = {}): GameSummary => ({
  id: 'G1',
  game: 'MULTIPLE_CHOICE',
  difficulty: 'NORMAL',
  source_kind: 'MY_WORDS',
  source_ref: null,
  status: 'FINISHED',
  round_count: 2,
  started_at: '2026-12-08T10:00:00Z',
  expires_at: '2026-12-08T11:00:00Z',
  finished_at: '2026-12-08T10:03:00Z',
  answered: 2,
  correct_count: 1,
  accuracy: 0.5,
  score: 10,
  duration_ms: 1000,
  xp_awarded: 7,
  xp: { xp_total: 137, level: 2, xp_to_next: 163 },
  missed: [{ position: 2, term: 'curriculum' }],
  ...over,
})

const failure = (status: number, body: Record<string, unknown>) => ({ status, body: { message: 'Refused', request_id: 'r1', ...body } })
const posted = (server: ReturnType<typeof mockServer>, path: string) => server.calls.filter((c) => c.method === 'POST' && c.path === path)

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
    [`GET ${V}/gamification`]: gamification(),
    [`GET ${V}/games`]: emptyHistory,
    [`GET ${V}/decks`]: { body: { data: [{ id: 'D1', title: 'Academic core', description: null, kind: 'SYSTEM', topic: null, level: null, word_count: 40, created_at: '' }], links: {}, meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 } } },
    [`GET ${V}/topics`]: { body: { data: [{ slug: 'education', name_en: 'Education', name_vi: 'Giáo dục', words_count: 30 }] } },
    ...extra,
  })

describe('Games hub', () => {
  it('shows the vocabulary nav with Games, the XP card and the free games left today', async () => {
    hubServer()
    renderApp('/dashboard/vocabulary/games')
    expect(await screen.findByRole('heading', { level: 1, name: 'Vocabulary games' }, wait)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Vocabulary sections' })
    expect(within(nav).getByRole('link', { name: 'Games' })).toHaveAttribute('href', '/dashboard/vocabulary/games')
    expect(within(nav).getByRole('link', { name: 'Games' })).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByText('3 of 5 games left today', undefined, wait)).toBeInTheDocument()
    const xp = await screen.findByRole('region', { name: 'Your XP and streak' }, wait)
    expect(within(xp).getByText('Level 2')).toBeInTheDocument()
    expect(within(xp).getByText('170 XP to the next level')).toBeInTheDocument()
    expect(within(xp).getByText('3 days')).toBeInTheDocument()
    expect(within(xp).getByText('Streak freezes: 1')).toBeInTheDocument()
    expect(within(xp).getByText(/keeps your streak going if you miss one day/)).toBeInTheDocument()
    expect(within(xp).queryByText(/lost|broken|failed/i)).toBeNull()
  })

  it('offers the four games with a description of the selected one, and boards for Word Match', async () => {
    hubServer()
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games')
    const group = await screen.findByRole('group', { name: 'Game' }, wait)
    expect(within(group).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual([
      'Multiple choice',
      'Word Match',
      'Type the word',
      'Fill the gap',
    ])
    expect(group).toHaveAccessibleDescription('Pick the right meaning or word from four options.')
    await user.click(within(group).getByRole('radio', { name: 'Word Match' }))
    expect(group).toHaveAccessibleDescription('Pair six words with their meanings on one board.')
    expect(screen.getByRole('combobox', { name: 'Boards' })).toHaveValue('5')
  })

  it('starts a game from My words with the chosen difficulty and rounds, then opens the play page', async () => {
    const server = hubServer({
      [`POST ${V}/games`]: { status: 201, body: { data: gameSession([choiceRound(1)]) } },
      [`GET ${V}/games/G1`]: { body: { data: gameSession([choiceRound(1)]) } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games')
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Difficulty' }, wait), 'HARD')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Rounds' }), '15')
    await user.click(screen.getByRole('button', { name: 'Start game' }))
    expect(await screen.findByText('Round 1 of 1', undefined, wait)).toBeInTheDocument()
    expect(posted(server, `${V}/games`)[0].body).toEqual({ game: 'MULTIPLE_CHOICE', source_kind: 'MY_WORDS', difficulty: 'HARD', round_count: 15 })
  })

  it('needs a deck before starting from a deck, then sends its id as source_ref', async () => {
    const server = hubServer({
      [`POST ${V}/games`]: { status: 201, body: { data: gameSession([choiceRound(1)], { source_kind: 'DECK', source_ref: 'D1' }) } },
      [`GET ${V}/games/G1`]: { body: { data: gameSession([choiceRound(1)]) } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games')
    await user.click(await screen.findByRole('radio', { name: 'A deck' }, wait))
    await user.click(screen.getByRole('button', { name: 'Start game' }))
    expect(await screen.findByText('Choose a deck or a topic first.')).toBeInTheDocument()
    expect(posted(server, `${V}/games`)).toHaveLength(0)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Deck' }), 'D1')
    await user.click(screen.getByRole('button', { name: 'Start game' }))
    await screen.findByText('Round 1 of 1', undefined, wait)
    expect(posted(server, `${V}/games`)[0].body).toMatchObject({ source_kind: 'DECK', source_ref: 'D1' })
  })

  it('shows not_enough_words as a friendly message with the minimum and a link to save more words', async () => {
    hubServer({ [`POST ${V}/games`]: failure(422, { reason: 'not_enough_words', code: 'validation_failed', minimum: 6, available: 2 }) })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games')
    await user.click(await screen.findByRole('button', { name: 'Start game' }, wait))
    const alert = await screen.findByText('Not enough words for this game yet', undefined, wait)
    const box = alert.closest('.alert') as HTMLElement
    expect(box).toHaveTextContent('at least 6 usable words and this source has 2')
    expect(within(box).getByRole('link', { name: 'Find words to save' })).toHaveAttribute('href', '/dashboard/vocabulary')
    // The review link of the nav is still there.
    expect(screen.getByRole('link', { name: /Review/ })).toHaveAttribute('href', '/dashboard/vocabulary/review')
  })

  it('shows the daily_limit refusal with a pricing link and keeps review reachable', async () => {
    hubServer({
      [`POST ${V}/games`]: failure(403, {
        code: 'forbidden',
        reason: 'daily_limit',
        quota: { plan: 'FREE', games_per_day: 5, used_today: 5, remaining: 0, resets_at: '2026-12-09T00:00:00Z' },
        links: { pricing: '/pricing' },
      }),
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games')
    await user.click(await screen.findByRole('button', { name: 'Start game' }, wait))
    const box = (await screen.findByText("You have played all of today's free games", undefined, wait)).closest('.alert') as HTMLElement
    expect(box).toHaveTextContent('5 games a day')
    expect(within(box).getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/pricing')
    expect(within(box).getByRole('link', { name: 'Go to review' })).toHaveAttribute('href', '/dashboard/vocabulary/review')
  })

  it('with no games left today, shows the limit up front and disables Start', async () => {
    hubServer({
      [`GET ${V}/gamification`]: gamification({ games: { plan: 'FREE', games_per_day: 5, used_today: 5, remaining: 0, resets_at: '2026-12-09T00:00:00Z' } }),
    })
    renderApp('/dashboard/vocabulary/games')
    expect(await screen.findByText('0 of 5 games left today', undefined, wait)).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'See plans' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start game' })).toBeDisabled()
  })

  it('says unlimited for plans without a daily limit', async () => {
    hubServer({
      [`GET ${V}/gamification`]: gamification({ games: { plan: 'PLUS', games_per_day: null, used_today: 9, remaining: null, resets_at: '2026-12-09T00:00:00Z' } }),
    })
    renderApp('/dashboard/vocabulary/games')
    expect(await screen.findByText('Unlimited games on your plan', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start game' })).toBeEnabled()
  })

  it('lists recent games with resume and results links', async () => {
    hubServer({ [`GET ${V}/games`]: history([{ id: 'A1', status: 'ACTIVE', correct_count: null, xp_awarded: 0 }, { id: 'F1' }, { id: 'X1', status: 'ABANDONED' }]) })
    renderApp('/dashboard/vocabulary/games')
    const list = await screen.findByRole('list', { name: 'Recent games' }, wait)
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(within(items[0]).getByText('In progress')).toBeInTheDocument()
    expect(within(items[0]).getByRole('link', { name: /Resume/ })).toHaveAttribute('href', '/dashboard/vocabulary/games/A1')
    expect(within(items[1]).getByText(/8 of 10 correct/)).toBeInTheDocument()
    expect(within(items[1]).getByText(/\+21 XP/)).toBeInTheDocument()
    expect(within(items[1]).getByRole('link', { name: /View results/ })).toHaveAttribute('href', '/dashboard/vocabulary/games/F1')
    expect(within(items[2]).getByText('Ended')).toBeInTheDocument()
    expect(within(items[2]).queryByRole('link')).toBeNull()
  })

  it('shows the Vietnamese copy', async () => {
    window.localStorage.setItem('locale', 'vi')
    hubServer()
    renderApp('/dashboard/vocabulary/games')
    expect(await screen.findByRole('heading', { level: 1, name: 'Trò chơi từ vựng' }, wait)).toBeInTheDocument()
    expect(await screen.findByText('Hôm nay còn 3/5 lượt chơi', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Lượt bảo vệ chuỗi: 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bắt đầu chơi' })).toBeInTheDocument()
  })
})

const playServer = (rounds: GameRound[], extra: Table = {}, over: Partial<GameSession> = {}) =>
  mockServer({
    ...base,
    [`GET ${V}/gamification`]: gamification(),
    [`GET ${V}/games`]: emptyHistory,
    [`GET ${V}/games/G1`]: { body: { data: gameSession(rounds, over) } },
    ...extra,
  })

const answerBody = (server: ReturnType<typeof mockServer>) => posted(server, `${V}/games/G1/answer`).map((c) => c.body as { position: number; response: unknown; response_ms: number })

describe('Play: CHOICE', () => {
  it('plays with the keyboard: 1-4 answers at once, feedback has text and icon, Next gets focus, then results', async () => {
    const results = [graded(1, false), graded(2, true, { explanation: null })]
    let n = 0
    const server = playServer([choiceRound(1), choiceRound(2)], {
      [`POST ${V}/games/G1/answer`]: () => ({ body: { data: results[n++] } }),
      [`POST ${V}/games/G1/finish`]: { body: { data: summary() } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    expect(await screen.findByText('Round 1 of 2', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('word1')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'What does this word mean?' })).toHaveFocus()

    await user.keyboard('2')
    const status = await screen.findByText('Not quite.', undefined, wait)
    expect(status.closest('[role="status"]')).not.toBeNull()
    expect(screen.getByText('The answer is: opt C')).toBeInTheDocument()
    expect(screen.getByText('Example: Example sentence 1.')).toBeInTheDocument()
    // The correct option carries an icon and a text mark, the wrong pick does not rely on colour either.
    const optC = screen.getByRole('button', { name: /opt C/ })
    expect(optC).toHaveTextContent('Correct answer')
    expect(optC.querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('button', { name: /opt B/ }).querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Next round' })).toHaveFocus()
    expect(answerBody(server)).toHaveLength(1)
    expect(answerBody(server)[0]).toMatchObject({ position: 1, response: 1 })
    expect(typeof answerBody(server)[0].response_ms).toBe('number')

    await user.click(screen.getByRole('button', { name: 'Next round' }))
    expect(await screen.findByText('Round 2 of 2')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'What does this word mean?' })).toHaveFocus()
    // Arrow keys move between options; Enter activates the focused one.
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: /opt A/ })).toHaveFocus()
    await user.keyboard('{ArrowDown}{Enter}')
    await screen.findByText('Correct.', undefined, wait)
    expect(answerBody(server)[1]).toMatchObject({ position: 2, response: 1 })

    await user.click(screen.getByRole('button', { name: 'See results' }))
    const head = await screen.findByRole('heading', { level: 2, name: 'Game finished' }, wait)
    expect(head).toHaveFocus()
    expect(posted(server, `${V}/games/G1/finish`)).toHaveLength(1)
    expect(screen.getByText('+7 XP')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(screen.getByText(/Level 2/)).toBeInTheDocument()
    expect(screen.getByText(/163 XP to level 3/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Look up curriculum' })).toHaveAttribute('href', '/dashboard/vocabulary?q=curriculum')
    expect(screen.getByRole('link', { name: 'Review these words' })).toHaveAttribute('href', '/dashboard/vocabulary/review')
    expect(screen.getByRole('link', { name: 'Back to games' })).toHaveAttribute('href', '/dashboard/vocabulary/games')
    expect(screen.queryByText(/wrong|fail|bad|lose|lost/i)).toBeNull()
  })

  it('ignores a second answer while the first is being sent, and shows nothing but the choice after a click', async () => {
    const server = playServer([choiceRound(1)], { [`POST ${V}/games/G1/answer`]: { body: { data: graded(1, true) } } })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    await user.click(await screen.findByRole('button', { name: /opt C/ }, wait))
    await user.keyboard('1')
    await screen.findByText('Correct.', undefined, wait)
    await user.keyboard('3')
    expect(answerBody(server)).toHaveLength(1)
  })

  it('keeps the answer and offers Try again when saving fails, then sends the same request', async () => {
    let calls = 0
    const server = playServer([choiceRound(1)], {
      [`POST ${V}/games/G1/answer`]: () => (++calls === 1 ? failure(500, { code: 'server_error' }) : { body: { data: graded(1, true, { duplicate: true }) } }),
    })

    it('surfaces hearts_exhausted without retrying and preserves the unanswered round', async () => {
      const server = playServer([choiceRound(1), choiceRound(2)], {
        [`POST ${V}/games/G1/answer`]: failure(403, { code: 'forbidden', reason: 'hearts_exhausted', message: 'No hearts remain' }),
      })
      const user = userEvent.setup()
      renderApp('/dashboard/vocabulary/games/G1')
      await user.click(await screen.findByRole('button', { name: /opt C/ }, wait))
      expect(await screen.findByRole('alert')).toHaveTextContent('No hearts remain today')
      expect(screen.getByText('Round 1 of 2')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
      expect(answerBody(server)).toHaveLength(1)
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    await user.click(await screen.findByRole('button', { name: /opt C/ }, wait))
    expect(await screen.findByText('Your answer could not be saved. Check your connection and try again.', undefined, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByText('Correct.', undefined, wait)
    const [first, second] = answerBody(server)
    expect(second).toEqual(first)
  })

  it('shows a friendly message and a link back to the hub when the session expired', async () => {
    playServer([choiceRound(1)], { [`POST ${V}/games/G1/answer`]: failure(409, { code: 'conflict', reason: 'session_expired' }) })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    await user.click(await screen.findByRole('button', { name: /opt A/ }, wait))
    const head = await screen.findByRole('heading', { name: 'This game has ended' }, wait)
    expect(head).toHaveFocus()
    expect(screen.getByText(/saved words and review schedule are untouched/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to games' })).toHaveAttribute('href', '/dashboard/vocabulary/games')
  })

  it('shows the ended message for an abandoned session without any round', async () => {
    playServer([choiceRound(1)], {}, { status: 'ABANDONED' })
    renderApp('/dashboard/vocabulary/games/G1')
    expect(await screen.findByRole('heading', { name: 'This game has ended' }, wait)).toBeInTheDocument()
  })

  it('resumes at the first unanswered round with the earlier result kept', async () => {
    const server = playServer(
      [choiceRound(1, { answered: true, result: graded(1, true) }), choiceRound(2), choiceRound(3)],
      { [`POST ${V}/games/G1/answer`]: { body: { data: graded(2, true) } } },
    )
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    expect(await screen.findByText('Round 2 of 3', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('word2')).toBeInTheDocument()
    await user.keyboard('1')
    await screen.findByText('Correct.', undefined, wait)
    expect(answerBody(server)[0]).toMatchObject({ position: 2 })
  })

  it('opens a finished session on its results (finish is idempotent) without asking a question', async () => {
    const server = playServer([choiceRound(1, { answered: true, result: graded(1, true) })], { [`POST ${V}/games/G1/finish`]: { body: { data: summary({ round_count: 1, correct_count: 1, accuracy: 1, missed: [] }) } } }, { status: 'FINISHED' })
    renderApp('/dashboard/vocabulary/games/G1')
    expect(await screen.findByRole('heading', { level: 2, name: 'Game finished' }, wait)).toBeInTheDocument()
    expect(screen.getByText('No missed words. Well done!')).toBeInTheDocument()
    expect(posted(server, `${V}/games/G1/finish`)).toHaveLength(1)
  })

  it('explains a zero XP result without blame, and Play again starts the same game', async () => {
    const server = playServer([choiceRound(1, { answered: true, result: graded(1, false) })], {
      [`POST ${V}/games/G1/finish`]: { body: { data: summary({ xp_awarded: 0, round_count: 1, correct_count: 0, accuracy: 0 }) } },
      [`POST ${V}/games`]: { status: 201, body: { data: gameSession([choiceRound(1)], { id: 'G2' }) } },
      [`GET ${V}/games/G2`]: { body: { data: gameSession([choiceRound(1)], { id: 'G2' }) } },
    }, { status: 'FINISHED' })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    expect(await screen.findByText('No XP was added this time. Daily XP limits can apply.', undefined, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Play again' }))
    await screen.findByText('Round 1 of 1', undefined, wait)
    expect(posted(server, `${V}/games`)[0].body).toEqual({ game: 'MULTIPLE_CHOICE', source_kind: 'MY_WORDS', difficulty: 'NORMAL', round_count: 1 })
  })

  it('renders a cloze round with the CHOICE renderer (gap prompt)', async () => {
    playServer([choiceRound(1, { direction: 'CLOZE', prompt: 'The _____ was long.' })])
    renderApp('/dashboard/vocabulary/games/G1')
    expect(await screen.findByText('Which word fills the gap?', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('The _____ was long.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^\d?\s?opt/ }).length + screen.getAllByText(/^opt /).length).toBeGreaterThanOrEqual(4)
  })
})

describe('Play: TYPE', () => {
  const typeRound = (over: Partial<GameRound> = {}) => ({ position: 1, kind: 'TYPE', prompt: 'a long study plan: the _____', pos: 'noun', hint: { first_letter: 'c', length: 10 }, answered: false, ...over }) as GameRound

  it('focuses the labelled input, shows the hint on EASY, submits with Enter and shows the headword', async () => {
    const server = playServer([typeRound()], { [`POST ${V}/games/G1/answer`]: { body: { data: { ...graded(1, false), correct_answer: { text: 'curriculum' }, explanation: null } } } }, { game: 'TYPE_WORD', difficulty: 'EASY' })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    const input = await screen.findByLabelText('Your answer', undefined, wait)
    expect(input).toHaveFocus()
    expect(screen.getByText('Starts with "c", 10 letters')).toBeInTheDocument()
    await user.type(input, 'curiculum{Enter}')
    expect(await screen.findByText('The word is: curriculum', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Not quite.')).toBeInTheDocument()
    expect(screen.getByText('You typed: curiculum')).toBeInTheDocument()
    expect(answerBody(server)[0]).toMatchObject({ position: 1, response: 'curiculum' })
  })

  it('has no hint on NORMAL and does not submit an empty answer', async () => {
    const server = playServer([typeRound({ hint: null })], {}, { game: 'TYPE_WORD' })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    const input = await screen.findByLabelText('Your answer', undefined, wait)
    expect(screen.queryByText(/Starts with/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
    await user.type(input, '   {Enter}')
    expect(answerBody(server)).toHaveLength(0)
  })
})

describe('Play: MATCH', () => {
  const matchRound = (over: Partial<GameRound> = {}) =>
    ({ position: 1, kind: 'MATCH', left: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'], right: ['m-zeta', 'm-alpha', 'm-delta', 'm-beta', 'm-epsilon', 'm-gamma'], answered: false, ...over }) as GameRound
  // Right tile index of each left term (alpha -> 1, beta -> 3, gamma -> 5, delta -> 2, epsilon -> 4, zeta -> 0).
  const KEY = [1, 3, 5, 2, 4, 0]
  const NAMES = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta']

  it('pairs terms and meanings with buttons only, enables Check when complete and posts the right tile of each left tile', async () => {
    const server = playServer([matchRound()], {
      [`POST ${V}/games/G1/answer`]: { body: { data: { position: 1, correct: false, correct_answer: { pairs: KEY }, explanation: null, pairs_correct: 4, duplicate: false } } },
    }, { game: 'MATCH_PAIRS' })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    await screen.findByText('Match each word with its meaning.', undefined, wait)
    const check = screen.getByRole('button', { name: 'Check board' })
    expect(check).toBeDisabled()
    expect(screen.getByText('Paired 0 of 6')).toBeInTheDocument()

    // Wrong on purpose for the last two: delta -> m-epsilon (4), epsilon -> m-delta (2).
    const pairs = [1, 3, 5, 4, 2, 0]
    for (const [left, right] of pairs.entries()) {
      await user.click(screen.getByRole('button', { name: new RegExp(`^${NAMES[left]}`) }))
      expect(screen.getByRole('button', { name: new RegExp(`^${NAMES[left]}.*selected`) })).toHaveAttribute('aria-pressed', 'true')
      await user.click(screen.getByRole('button', { name: new RegExp(`m-${['zeta', 'alpha', 'delta', 'beta', 'epsilon', 'gamma'][right]}`) }))
    }
    expect(screen.getByText('Paired 6 of 6')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^alpha.*paired with 2/ })).toBeInTheDocument()
    await user.click(check)
    expect(await screen.findByText('You matched 4 of 6 pairs.', undefined, wait)).toBeInTheDocument()
    expect(answerBody(server)[0].response).toEqual(pairs)
    const answers = screen.getByRole('heading', { name: 'Correct pairs' }).parentElement as HTMLElement
    expect(within(answers).getAllByText('(right)')).toHaveLength(4)
    expect(within(answers).getAllByText('(not matched)')).toHaveLength(2)
  })

  it('lets the learner undo a pair and start over', async () => {
    playServer([matchRound()], {}, { game: 'MATCH_PAIRS' })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games/G1')
    await screen.findByText('Match each word with its meaning.', undefined, wait)
    await user.click(screen.getByRole('button', { name: /^alpha/ }))
    await user.click(screen.getByRole('button', { name: /m-alpha/ }))
    expect(screen.getByText('Paired 1 of 6')).toBeInTheDocument()
    // Pressing the paired meaning again frees it.
    await user.click(screen.getByRole('button', { name: /m-alpha/ }))
    expect(screen.getByText('Paired 0 of 6')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^beta/ }))
    await user.click(screen.getByRole('button', { name: /m-beta/ }))
    await user.click(screen.getByRole('button', { name: 'Start over' }))
    expect(screen.getByText('Paired 0 of 6')).toBeInTheDocument()
  })
})

describe('XP on other pages', () => {
  const progress = {
    timezone: 'Asia/Ho_Chi_Minh',
    today: '2026-12-08',
    words: { NEW: 3, LEARNING: 4, REVIEWING: 2, MASTERED: 1, total: 10, leech: 1, suspended: 0 },
    due_today: 5,
    goal: { daily_new_cards: 10, new_today: 4, reviewed_today: 9, met_today: false },
    streak: { current: 0, longest: 7, freezes_available: 2 },
    xp: { xp_total: 1000, level: 4, xp_to_next: null, today: 0 },
    last_14_days: [],
    accuracy_14d: null,
    forecast_7d: [],
  }

  it('the vocabulary progress page shows level, XP, streak freezes and a calm zero streak', async () => {
    mockServer({ ...base, [`GET ${V}/progress`]: { body: { data: progress } } })
    renderApp('/dashboard/vocabulary/progress')
    expect(await screen.findByText('Level 4', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('1,000 XP')).toBeInTheDocument()
    expect(screen.getByText('Top level reached')).toBeInTheDocument()
    expect(screen.getByText('Streak freezes: 2')).toBeInTheDocument()
    expect(screen.getByText(/never for sale/)).toBeInTheDocument()
  })

  it('the review summary shows XP today from the gamification endpoint', async () => {
    const card = {
      user_word_id: '1', kind: 'bank', term: 'word1', pos: 'noun', is_new: false, state: 'LEARNING', box: 1, due_on: '2026-12-08', leech: false, ipa: null,
      meaning: null, example: null, note: null, context_sentence: null, word_available: true,
      senses: [{ definition_en: 'definition 1', meaning_vi: 'nghĩa 1', example_en: null, example_vi: null }],
    }
    mockServer({
      ...base,
      [`GET ${V}/gamification`]: gamification(),
      [`GET ${V}/review/queue`]: { body: { data: [card], meta: { counts: { due: 1, new_available: 0, new_today: 0, reviewed_today: 0, goal: 10 }, has_more: false, next_offset: null, accent: 'en-GB', show_vi: true } } },
      [`POST ${V}/reviews`]: (_u, init) => ({
        body: { data: (JSON.parse(String(init?.body)) as { events: { client_event_id: string; user_word_id: string }[] }).events.map((e) => ({ ...e, ok: true, box: 2, due_on: '2026-12-10', state: 'LEARNING', leech: false, duplicate: false })), meta: { counts: { due: 0, new_available: 0, new_today: 0, reviewed_today: 1, goal: 10 } } },
      }),
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await user.click(await screen.findByRole('button', { name: 'Show answer' }, wait))
    await user.click(screen.getByRole('button', { name: /Good/ }))
    expect(await screen.findByText('XP today: 12 (level 2)', undefined, wait)).toBeInTheDocument()
  })

  it('a failed start shows a generic message, not a stack of details', async () => {
    mockServer({ ...base, [`GET ${V}/gamification`]: gamification(), [`GET ${V}/games`]: emptyHistory, [`POST ${V}/games`]: failure(500, { code: 'server_error' }) })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/games')
    await user.click(await screen.findByRole('button', { name: 'Start game' }, wait))
    await waitFor(() => expect(screen.getByText('The game could not be started. Please try again.')).toBeInTheDocument())
  })
})
