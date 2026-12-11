import { render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import { mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { VocabularyBlock } from './StudyBlocks'

const wait = { timeout: 5000 }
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
    const region = await screen.findByRole('region', { name: 'Vocabulary' }, wait)
    await waitFor(() => expect(within(region).getByRole('link', { name: 'Review 5 cards' })).toHaveAttribute('href', '/practice/flashcards'))
    expect(within(region).queryByText('Sample data')).toBeNull()
    expect(within(region).getByText('Learning 6')).toBeInTheDocument()
    expect(within(region).getByText('Mastered 1')).toBeInTheDocument()
  })

  it('offers new words when nothing is due, shows zero progress without words and exposes errors with retry', async () => {
    mockServer({ 'GET /api/v1/account/overview': overviewWith({ ...stats, due_today: 0 }) })
    const first = renderBlock()
    expect(await screen.findByRole('link', { name: 'Learn new words' }, wait)).toHaveAttribute('href', '/practice/flashcards?mode=learn')
    first.unmount()

    mockServer({ 'GET /api/v1/account/overview': overviewWith({ due_today: 0, new: 0, learning: 0, reviewing: 0, mastered: 0, total: 0 }) })
    const second = renderBlock()
    const region = await screen.findByRole('region', { name: 'Vocabulary' }, wait)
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
