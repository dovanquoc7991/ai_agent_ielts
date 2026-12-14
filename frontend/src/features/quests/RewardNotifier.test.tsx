import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { api } from '../../api/client'
import { makeUser, mockServer } from '../../test/authHelpers'
import { makeLevel, makeOverview } from '../../test/gamificationHelpers'
import { renderApp } from '../../test/renderApp'
import { rewardsBetween } from './rewards'

const wait = { timeout: 5000 }

const before = makeOverview()
/** The same learner after one activity: more XP, a new level, a finished quest and a new medal. */
const after = makeOverview({
  xp_total: 4860,
  level: 11,
  quests: {
    ...before.quests,
    daily: before.quests.daily.map((q) => (q.key === 'review_10' ? { ...q, progress: 10, completed: true, completed_at: '2026-12-14T03:00:00+00:00' } : q)),
  },
  badges: before.badges.map((b) => (b.key === 'games_50' ? { ...b, progress: 50, earned: true, awarded_at: '2026-12-14T03:00:00+00:00' } : b)),
})

describe('rewardsBetween', () => {
  it('lists only what is new', () => {
    const rewards = rewardsBetween(before, after)
    expect(rewards.xp).toBe(160)
    expect(rewards.level).toBe(11)
    expect(rewards.quests.map((q) => q.key)).toEqual(['review_10'])
    expect(rewards.badges.map((b) => b.key)).toEqual(['games_50'])
    expect(rewardsBetween(after, after)).toEqual({ xp: 0, level: null, quests: [], badges: [] })
  })
})

describe('RewardNotifier', () => {
  afterEach(async () => {
    cleanup()
    await new Promise((resolve) => setTimeout(resolve, 50))
  })

  it('pops up the XP, level, quest and medal after an activity, once', async () => {
    let done = false
    const server = mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/gamification': () => ({ body: { data: done ? after : before } }),
      'GET /api/v1/gamification/level': () => ({ body: { data: makeLevel(done ? { xp_total: 4860, level: 11 } : {}) } }),
      'POST /api/v1/vocabulary/reviews': () => {
        done = true
        return { body: { data: [] } }
      },
    })
    const reads = () => server.calls.filter((c) => c.method === 'GET' && c.path === '/api/v1/gamification').length
    renderApp('/dashboard/settings')
    await waitFor(() => expect(reads()).toBeGreaterThan(0), wait)

    await act(() => api.post('/api/v1/vocabulary/reviews', { events: [] }))
    expect(await screen.findByText('+160 XP', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('You reached level 11')).toBeInTheDocument()
    expect(screen.getByText('Quest complete: Review 10 cards +10 XP')).toBeInTheDocument()
    // Three pop-ups show at a time; the medal follows when one is closed.
    screen.getAllByRole('button', { name: 'Dismiss notification' })[0].click()
    expect(await screen.findByText('New medal', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Games · Silver. Title: Skilled Player')).toBeInTheDocument()
  })
})
