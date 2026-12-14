import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Quest, SpellMistake } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { makeOverview } from '../../test/gamificationHelpers'
import { listOf, polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 5000 }

const quest = (key: string, event: string, over: Partial<Quest> = {}): Quest => ({
  key, event, target: 5, progress: 0, completed: false, completed_at: null, xp: 10, ...over,
})
const done = (key: string, event: string) => quest(key, event, { progress: 5, completed: true, completed_at: '2026-12-14T01:00:00Z' })

const overview = (daily: Quest[]): ServerReply => {
  const data = makeOverview()
  return { body: { data: { ...data, quests: { ...data.quests, daily } } } }
}
const mistake = (id: number, expected: string, miss_count: number, category: SpellMistake['category']): SpellMistake => ({
  id, category, level: 1, expected, miss_count, last_missed_at: '2026-12-13T01:00:00Z',
})
const spelling = (rows: SpellMistake[]): ServerReply => ({ body: { data: rows, count: rows.length } })
const words = (due: number): ServerReply => ({ body: { ...listOf([], { per_page: 1 }), counts: { all: due, due, learning: 0, mastered: 0 } } })

function home(routes: Record<string, ServerReply | (() => ServerReply)> = {}) {
  return mockServer({
    'GET /api/v1/auth/session': { body: { data: makeUser() } },
    'GET /api/v1/gamification': overview([quest('review_10', 'review', { target: 10, progress: 7 })]),
    'GET /api/v1/vocabulary/spelling/mistakes': spelling([]),
    'GET /api/v1/vocabulary/my-words': words(0),
    ...routes,
  })
}
const card = async (name: string) => screen.findByRole('region', { name }, wait)

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  window.localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

describe('home: today’s quests', () => {
  it('lists the first three unfinished daily quests and counts the finished ones', async () => {
    home({
      'GET /api/v1/gamification': overview([
        done('study_15', 'study'),
        quest('review_10', 'review', { target: 10, progress: 7 }),
        quest('review_30', 'review'),
        done('save_words_5', 'word'),
        quest('play_game', 'game'),
        quest('exam_day', 'exam'),
      ]),
    })
    renderApp('/dashboard')
    const today = await card('Today')
    const rows = await within(today).findAllByRole('listitem')
    expect(rows.map((row) => row.querySelector('.dh-today__label')?.textContent)).toEqual(['Review 10 cards', 'Review 30 cards', 'Play a game'])
    expect(within(today).getByText('2/6 quests done')).toBeInTheDocument()
    expect(within(rows[0]).getByText('7/10 · +10 XP')).toBeInTheDocument()
    expect(within(rows[2]).getByRole('link')).toHaveAttribute('href', '/dashboard/practice/games')
    expect(within(today).getByRole('link', { name: 'All quests' })).toHaveAttribute('href', '/dashboard/quests')

    // Four are unfinished: the button moves on to the next ones and wraps around.
    await userEvent.click(within(today).getByRole('button', { name: 'Swap quests' }))
    expect(within(today).getAllByRole('listitem').map((row) => row.querySelector('.dh-today__label')?.textContent)).toEqual([
      'Submit a test', 'Review 10 cards', 'Review 30 cards',
    ])
  })

  it('cheers and offers other features once every quest is done', async () => {
    home({ 'GET /api/v1/gamification': overview([done('study_15', 'study'), done('play_game', 'game')]) })
    renderApp('/dashboard')
    const today = await card('Today')
    expect(await within(today).findByText('Amazing, you have finished all of today’s quests!')).toBeInTheDocument()
    expect(within(today).getByText('2/2 quests done')).toBeInTheDocument()
    expect(within(today).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/dashboard/quests',
      '/dashboard/practice/games',
      '/dashboard/library',
      '/dashboard/leaderboard',
    ])
    expect(within(today).queryByRole('button', { name: 'Swap quests' })).toBeNull()
  })

  it('offers a retry when the quests cannot be loaded', async () => {
    home({ 'GET /api/v1/gamification': { status: 500, body: { message: 'Unavailable' } } })
    renderApp('/dashboard')
    const today = await card('Today')
    expect(await within(today).findByRole('button', { name: 'Try again' }, wait)).toBeInTheDocument()
  })
})

describe('home: mistakes to practise', () => {
  it('says how many mistakes and due words there are, highlighted, and leads to practice', async () => {
    home({
      'GET /api/v1/vocabulary/spelling/mistakes': spelling([mistake(1, 'rhythm', 1, 'NAME'), mistake(2, 'accommodation', 4, 'ADDRESS')]),
      'GET /api/v1/vocabulary/my-words': words(12),
    })
    renderApp('/dashboard')
    const mistakes = await card('Fix your mistakes')
    const link = await within(mistakes).findByRole('link', { name: 'Go to practice' })
    expect(link).toHaveAttribute('href', '/dashboard/practice')
    expect(mistakes.querySelector('.dh-mistakes__number')).toHaveTextContent('14')
    expect(mistakes).toHaveTextContent('Mistakes to practise today: 14')
    expect(mistakes).not.toHaveTextContent(/accommodation|rhythm/)
  })

  it('says so when there is nothing to fix', async () => {
    home()
    renderApp('/dashboard')
    const mistakes = await card('Fix your mistakes')
    expect(await within(mistakes).findByText('No mistakes to practise today')).toBeInTheDocument()
  })
})
