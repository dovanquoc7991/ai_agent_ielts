import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import { mockFetch } from '../../test/helpers'
import { XpStreakCard } from './XpStreakCard'

const gamification = (level: number, current = 3) => ({
  data: {
    xp_total: 120,
    level,
    xp_to_next: 80,
    today: { date: '2026-12-08', xp: 20, reviews: 4, game_rounds: 0, goal_met: false, caps: { review: { earned: 20, cap: 100 }, game: { earned: 0, cap: 100 } } },
    streak: { current, longest: 9, freezes_available: 2 },
    games: { plan: 'free', games_per_day: 3, used_today: 0, remaining: 3, resets_at: '2026-12-09T00:00:00Z' },
  },
})

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <XpStreakCard />
      </I18nProvider>
    </QueryClientProvider>,
  )
  return qc
}

afterEach(() => vi.unstubAllGlobals())

describe('XpStreakCard states', () => {
  it('shows a busy skeleton instead of nothing while loading, then the numbers', async () => {
    mockFetch((url) => (url.pathname.endsWith('/vocabulary/gamification') ? { body: gamification(2) } : undefined))
    setup()
    expect(document.querySelector('.vocab-xp[aria-busy="true"]')).not.toBeNull()
    expect(await screen.findByText('Level 2')).toBeInTheDocument()
    expect(document.querySelector('.vocab-xp[aria-busy="true"]')).toBeNull()
    expect(screen.getByText('3 days')).toBeInTheDocument()
    expect(screen.getByText('Streak freezes: 2')).toBeInTheDocument()
  })

  it('stays hidden when the request fails (non-critical)', async () => {
    mockFetch((url) => (url.pathname.endsWith('/vocabulary/gamification') ? { status: 500, body: { message: 'x', code: 'server_error' } } : undefined))
    setup()
    await vi.waitFor(() => expect(document.querySelector('.vocab-xp')).toBeNull())
  })

  it('announces a level-up only when the level rises after the first load', async () => {
    let level = 2
    mockFetch((url) => (url.pathname.endsWith('/vocabulary/gamification') ? { body: gamification(level) } : undefined))
    const qc = setup()
    await screen.findByText('Level 2')
    expect(screen.queryByText(/reached/)).toBeNull()
    level = 3
    await qc.invalidateQueries()
    expect(await screen.findByText('Level 3 reached! Great work.')).toBeInTheDocument()
  })
})
