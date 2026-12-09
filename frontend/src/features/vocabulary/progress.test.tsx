import { render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VocabProgress } from '../../api'
import { I18nProvider } from '../../i18n'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { VocabularyBlock } from '../dashboard/StudyBlocks'

const wait = { timeout: 5000 }
const V = '/api/v1/vocabulary'
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const settingsReply = { [`GET ${V}/settings`]: { body: { data: { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: false, speech_rate: 1 } } } }

const progress: VocabProgress = {
  timezone: 'Asia/Ho_Chi_Minh',
  today: '2026-12-08',
  words: { NEW: 3, LEARNING: 4, REVIEWING: 2, MASTERED: 1, total: 10, leech: 1, suspended: 0 },
  due_today: 5,
  goal: { daily_new_cards: 10, new_today: 4, reviewed_today: 9, met_today: false },
  streak: { current: 3, longest: 7, freezes_available: 1 },
  xp: { xp_total: 230, level: 2, xp_to_next: 70, today: 12 },
  last_14_days: Array.from({ length: 14 }, (_, i) => ({ date: `2026-11-${String(i + 15).padStart(2, '0')}`, reviews: i, accuracy: i === 0 ? null : 0.75 })),
  accuracy_14d: 0.8,
  forecast_7d: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${String(8 + i).padStart(2, '0')}`, due: i === 0 ? 5 : i })),
}

const overviewWith = (vocabulary: unknown) => ({
  body: {
    data: {
      active_packages_count: 0,
      active_package: null,
      tests_remaining: { limited: 0, has_unlimited: false },
      nearest_expiry: null,
      total_orders: 0,
      recent_transactions: [],
      ...(vocabulary === undefined ? {} : { vocabulary }),
    },
  },
})
const stats = { due_today: 5, new: 3, learning: 4, reviewing: 2, mastered: 1, total: 10 }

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

describe('Vocabulary nav', () => {
  it('shows the Review entry with the due count and a Progress link', async () => {
    mockServer({
      ...me,
      ...settingsReply,
      'GET /api/v1/account/overview': overviewWith(stats),
      [`GET ${V}/topics`]: { body: { data: [] } },
      [`GET ${V}/words`]: { body: { data: [], links: {}, meta: { current_page: 1, per_page: 20, total: 0, last_page: 1 } } },
    })
    renderApp('/dashboard/vocabulary')
    const nav = await screen.findByRole('navigation', { name: 'Vocabulary sections' }, wait)
    const link = within(nav).getByRole('link', { name: /Review/ })
    expect(link).toHaveAttribute('href', '/dashboard/vocabulary/review')
    await waitFor(() => expect(link).toHaveTextContent('5 due'))
    expect(within(nav).getByRole('link', { name: 'Progress' })).toHaveAttribute('href', '/dashboard/vocabulary/progress')
  })
})

describe('Vocabulary progress page', () => {
  it('renders level counts, goal, streak, accuracy and the forecast as text and tables', async () => {
    mockServer({ ...me, ...settingsReply, 'GET /api/v1/account/overview': overviewWith(stats), [`GET ${V}/progress`]: { body: { data: progress } } })
    renderApp('/dashboard/vocabulary/progress')
    expect(await screen.findByRole('heading', { level: 1, name: 'Vocabulary progress' }, wait)).toBeInTheDocument()
    const words = await screen.findByRole('table', { name: 'Words by level' }, wait)
    expect(within(words).getByRole('row', { name: /Learning 4/ })).toBeInTheDocument()
    expect(within(words).getByRole('row', { name: /Mastered 1/ })).toBeInTheDocument()
    expect(screen.getByText('4 of 10 new words')).toBeInTheDocument()
    expect(screen.getByText('Goal not met yet')).toBeInTheDocument()
    expect(screen.getByText('3 days')).toBeInTheDocument()
    expect(screen.getByText('Longest: 7 days')).toBeInTheDocument()
    expect(screen.getByText('80%')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Due in the next 7 days' })).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'Last 14 days' })).getAllByRole('row')).toHaveLength(15)
    expect(screen.getByRole('link', { name: 'Review now' })).toHaveAttribute('href', '/dashboard/vocabulary/review')
  })

  it('shows goal met in text', async () => {
    mockServer({
      ...me,
      ...settingsReply,
      'GET /api/v1/account/overview': overviewWith(stats),
      [`GET ${V}/progress`]: { body: { data: { ...progress, goal: { ...progress.goal, met_today: true } } } },
    })
    renderApp('/dashboard/vocabulary/progress')
    expect(await screen.findByText('Goal met', undefined, wait)).toBeInTheDocument()
  })

  it('shows an empty state without words', async () => {
    mockServer({ ...me, ...settingsReply, [`GET ${V}/progress`]: { body: { data: { ...progress, words: { ...progress.words, total: 0 } } } } })
    renderApp('/dashboard/vocabulary/progress')
    expect(await screen.findByRole('heading', { name: 'No words yet' }, wait)).toBeInTheDocument()
  })

  it('shows an error with retry', async () => {
    mockServer({ ...me, ...settingsReply, [`GET ${V}/progress`]: { status: 500, body: { message: 'boom', code: 'server_error' } } })
    renderApp('/dashboard/vocabulary/progress')
    expect(await screen.findByRole('button', { name: /try again/i }, wait)).toBeInTheDocument()
  })
})

describe('Dashboard vocabulary block (real data)', () => {
  function renderBlock() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
      <I18nProvider>
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <VocabularyBlock />
          </MemoryRouter>
        </QueryClientProvider>
      </I18nProvider>,
    )
  }

  it('shows the counts from /account/overview and a Review now link with the due number', async () => {
    mockServer({ 'GET /api/v1/account/overview': overviewWith(stats) })
    renderBlock()
    const region = await screen.findByRole('region', { name: 'Vocabulary · new decks' }, wait)
    await waitFor(() => expect(within(region).getByRole('link', { name: 'Review 5 cards' })).toHaveAttribute('href', '/dashboard/vocabulary/review'))
    expect(within(region).queryByText('Sample data')).toBeNull()
    expect(within(region).getByText('Learning 6')).toBeInTheDocument()
    expect(within(region).getByText('Mastered 1')).toBeInTheDocument()
  })

  it('offers new words when nothing is due, shows zero progress without words and exposes errors with retry', async () => {
    mockServer({ 'GET /api/v1/account/overview': overviewWith({ ...stats, due_today: 0 }) })
    const first = renderBlock()
    expect(await screen.findByRole('link', { name: 'Learn new words' }, wait)).toHaveAttribute('href', '/dashboard/vocabulary/learn')
    first.unmount()

    mockServer({ 'GET /api/v1/account/overview': overviewWith({ due_today: 0, new: 0, learning: 0, reviewing: 0, mastered: 0, total: 0 }) })
    const second = renderBlock()
    const region = await screen.findByRole('region', { name: 'Vocabulary · new decks' }, wait)
    expect(await within(region).findByText('Your words: 0', undefined, wait)).toBeInTheDocument()
    expect(within(region).getByText('Mastered 0')).toBeInTheDocument()
    expect(within(region).getByText('Learning 0')).toBeInTheDocument()
    expect(within(region).getByText('New 0')).toBeInTheDocument()
    expect(within(region).queryByRole('heading', { name: 'No words yet' })).toBeNull()
    second.unmount()

    mockServer({ 'GET /api/v1/account/overview': { status: 500, body: { message: 'boom', code: 'server_error' } } })
    renderBlock()
    expect(await screen.findByText('Could not load your vocabulary', undefined, wait)).toBeInTheDocument()
  })
})
