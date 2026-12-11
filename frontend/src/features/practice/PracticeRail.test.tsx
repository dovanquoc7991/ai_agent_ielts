import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { makePlan, planReply } from '../../test/planHelpers'
import { renderApp } from '../../test/renderApp'
import { resetViewport, setViewport } from '../../test/helpers'

const wait = { timeout: 15000 }
vi.setConfig({ testTimeout: 30000 })
const V = '/api/v1/vocabulary'

const counts = (over = {}) => ({ due: 12, NEW: 20, LEARNING: 35, REVIEWING: 45, MASTERED: 28, total: 128, leech: 0, suspended: 0, ...over })
const data = {
  'GET /api/v1/me': { body: { data: makeUser() } },
  'GET /api/v1/me/plan': planReply(makePlan('FREE')),
  [`GET ${V}/my-words`]: { body: { data: [], links: {}, meta: { current_page: 1, per_page: 1, total: 12, last_page: 12 }, counts: counts() } },
  [`GET ${V}/progress`]: {
    body: {
      data: {
        words: counts(),
        goal: { daily_new_cards: 10, new_today: 6, reviewed_today: 18, met_today: false },
        forecast_7d: [{ date: '2026-12-14', due: 9 }, { date: '2026-12-15', due: 4 }],
      },
    },
  },
  [`GET ${V}/spelling/mistakes`]: {
    body: { count: 1, data: [{ id: 1, category: 'DATE_TIME', level: 1, expected: 'Wednesday', miss_count: 3, last_missed_at: '2026-12-10T00:00:00Z' }] },
  },
  [`GET ${V}/spelling/stats`]: {
    body: { data: [{ category: 'PHONE', level: 2, sessions: 5, best_score_pct: 90, avg_score_pct_30d: 70, last_score_pct: 80, last_played_at: '2026-12-10T10:00:00Z' }] },
  },
  [`GET ${V}/games/stats`]: {
    body: { data: [{ game: 'CLOZE', sessions: 2, best_score_pct: 60, avg_score_pct_30d: 55, last_score_pct: 50, last_played_at: '2026-12-01T10:00:00Z' }] },
  },
}

const rail = () => within(document.querySelector<HTMLElement>('#dash-rail')!)
const card = async (title: string) => (await screen.findByRole('heading', { name: title }, wait)).closest<HTMLElement>('#dash-rail .card')!
const shown = (title: string) => rail().queryByRole('heading', { name: title })

beforeEach(() => {
  setXsrfCookie()
  window.localStorage.clear()
  // The rail only renders on wide screens.
  setViewport(1440)
})
afterEach(resetViewport)

describe('Practice right rail', () => {
  it('shows what to review, the last game played, the daily goal and the words on the hub', async () => {
    mockServer(data)
    renderApp('/dashboard/practice')

    const due = await card('To review today')
    expect(await within(due).findByText('Old spelling mistakes')).toBeInTheDocument()
    expect(await within(due).findByRole('link', { name: 'Review now' })).toHaveAttribute('href', '/practice/flashcards?source=review')

    const resume = await card('Keep playing')
    expect(within(resume).getByText('Level 2 · 5 plays')).toBeInTheDocument()
    expect(within(resume).getByRole('link', { name: 'Keep going' })).toHaveAttribute('href', '/dashboard/practice/spelling/phone')

    expect(await card("Today's goal")).toHaveTextContent('6 / 10 words')
    expect(await card('Your words')).toHaveTextContent('28 / 128 words mastered')
    expect(shown('Often misspelt')).not.toBeInTheDocument()
    expect(shown('Next 7 days of reviews')).not.toBeInTheDocument()
  })

  it('adds the misspelt items on the spelling pages', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...data, [`POST ${V}/spelling/mistakes/sessions`]: { status: 422, body: { message: 'no' } } })
    renderApp('/dashboard/practice/spelling')

    const mistakes = await card('Often misspelt')
    expect(within(mistakes).getByText('Wednesday')).toBeInTheDocument()
    expect(within(mistakes).getByText('3 times')).toBeInTheDocument()
    await user.click(within(mistakes).getByRole('button', { name: 'Practise mistakes' }))
    expect(server.calls.filter((c) => c.method === 'POST' && c.path === `${V}/spelling/mistakes/sessions`)).toHaveLength(1)
  })

  it('adds the review days on the vocabulary page', async () => {
    mockServer(data)
    renderApp('/dashboard/practice/vocabulary')

    const forecast = await card('Next 7 days of reviews')
    expect(within(forecast).getByRole('listitem', { name: 'Mon: 9 words' })).toBeInTheDocument()
    expect(shown('Keep playing')).not.toBeInTheDocument()
  })

  it('hides the cards that have nothing to show', async () => {
    mockServer({
      ...data,
      [`GET ${V}/my-words`]: { body: { data: [], links: {}, meta: { current_page: 1, per_page: 1, total: 0, last_page: 1 }, counts: counts({ due: 0 }) } },
      [`GET ${V}/spelling/mistakes`]: { body: { count: 0, data: [] } },
      [`GET ${V}/spelling/stats`]: { body: { data: [] } },
      [`GET ${V}/games/stats`]: { status: 500, body: {} },
    })
    renderApp('/dashboard/practice')

    await card("Today's goal")
    expect(shown('To review today')).not.toBeInTheDocument()
    expect(shown('Keep playing')).not.toBeInTheDocument()
  })
})
