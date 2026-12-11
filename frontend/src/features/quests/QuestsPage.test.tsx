import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { makeUser, mockServer } from '../../test/authHelpers'
import { makeLevel, makeOverview } from '../../test/gamificationHelpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 5000 }
const server = {
  'GET /api/v1/me': { body: { data: makeUser() } },
  'GET /api/v1/gamification': { body: { data: makeOverview() } },
  'GET /api/v1/gamification/level': { body: { data: makeLevel() } },
}

describe('QuestsPage', () => {
  afterEach(async () => {
    // The dashboard's study-time heartbeat sends on unmount: let it finish before the next test's server is set up.
    cleanup()
    await new Promise((resolve) => setTimeout(resolve, 50))
  })

  it('shows the level, both XP counts and the quests with unfinished ones first', async () => {
    mockServer(server)
    renderApp('/dashboard/quests')
    expect(await screen.findByRole('heading', { level: 1, name: 'Quests' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Level 10' })).toHaveAttribute('value', '200')
    expect(screen.getByText('800 XP to level 11')).toBeInTheDocument()
    expect(screen.getByText('Activity XP today: 42')).toBeInTheDocument()
    expect(screen.getByText('Quest XP today: 10')).toBeInTheDocument()

    const today = screen.getByRole('region', { name: 'Today' })
    const titles = () => within(today).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles()).toEqual(['Study 15 minutes', 'Review 10 cards', 'Save 5 new words', 'Submit a test'])
    await userEvent.click(within(today).getByRole('button', { name: 'Show more (1)' }))
    expect(titles()).toHaveLength(5)
    expect(within(today).getByText('Completed')).toBeInTheDocument()
    expect(within(today).getByRole('link', { name: 'Review 10 cards' })).toHaveAttribute('href', '/dashboard/practice/vocabulary')
    expect(within(today).queryByRole('link', { name: 'Play a game' })).toBeNull()

    const badges = screen.getByRole('region', { name: 'Badges' })
    expect(within(badges).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['First game', 'Games · Bronze', 'Test practice'])
    // The card holds the medal won and works toward the next one; titles stay on the profile.
    expect(within(badges).getByText('Finish 50 games.')).toBeInTheDocument()
    expect(within(badges).getByText('12/50')).toBeInTheDocument()
    expect(badges.querySelector('svg[data-family="game"][data-tier="1"]')).not.toBeNull()
    expect(within(badges).queryByText('Newcomer')).toBeNull()
    expect(screen.queryByRole('region', { name: 'XP per activity' })).toBeNull()
  })

  it('moves the card to the next medal once that tier is earned', async () => {
    const upgraded = makeOverview().badges.map((b) =>
      b.key === 'games_50' ? { ...b, progress: 50, earned: true, awarded_at: '2026-12-14T02:00:00+00:00' } : b,
    )
    mockServer({ ...server, 'GET /api/v1/gamification': { body: { data: makeOverview({ badges: upgraded }) } } })
    renderApp('/dashboard/quests')
    const badges = await screen.findByRole('region', { name: 'Badges' }, wait)
    expect(within(badges).getByRole('heading', { level: 3, name: 'Games · Silver' })).toBeInTheDocument()
    expect(badges.querySelector('svg[data-family="game"][data-tier="2"]')).not.toBeNull()
  })

  it('shows the level, the worn title behind its medal and the aura on the profile banner', async () => {
    mockServer({ ...server, 'GET /api/v1/gamification/level': { body: { data: makeLevel({ title_key: 'games_10' }) } } })
    const { container } = renderApp('/dashboard/profile')
    const banner = await screen.findByRole('region', { name: 'Personal information' }, wait)
    expect(await within(banner).findByText('Level 10', undefined, wait)).toBeInTheDocument()
    const title = within(banner).getByText('Newcomer')
    expect(title.previousElementSibling).toBe(banner.querySelector('svg[data-family="game"][data-tier="1"]'))
    expect(container.querySelector('.profile-hero__avatar .aura')).toHaveAttribute('data-tier', '2')
    expect(screen.queryByRole('switch', { name: 'Show aura' })).toBeNull()
    expect(screen.queryByRole('progressbar', { name: 'Level 10' })).toBeNull()
  })

  it('shows no medal without a worn title', async () => {
    mockServer(server)
    renderApp('/dashboard/profile')
    const banner = await screen.findByRole('region', { name: 'Personal information' }, wait)
    expect(await within(banner).findByText('Level 10', undefined, wait)).toBeInTheDocument()
    expect(banner.querySelector('svg[data-family]')).toBeNull()
  })

  it('saves the aura and title choices from the edit view', async () => {
    let saved = false
    const now = () => (saved ? { show_aura: false, title_key: 'games_10' } : {})
    const api = mockServer({
      ...server,
      'GET /api/v1/gamification': () => ({ body: { data: makeOverview(now()) } }),
      'GET /api/v1/gamification/level': () => ({ body: { data: makeLevel(now()) } }),
      'PUT /api/v1/gamification/settings': () => {
        saved = true
        return { body: { data: makeLevel({ show_aura: false, title_key: 'games_10' }) } }
      },
    })
    const { container } = renderApp('/dashboard/profile')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit profile' }, wait))
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Title you wear' }, wait), 'games_10')
    await userEvent.click(screen.getByRole('switch', { name: 'Show aura' }))
    // Nothing is sent before Save.
    expect(api.calls.some((c) => c.method === 'PUT')).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({ title_key: 'games_10', show_aura: false }))
    await waitFor(() => expect(container.querySelector('.profile-hero__avatar .aura')).toBeNull())
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false)
  })

  it('shows the title, medal and aura to an admin too', async () => {
    mockServer({
      ...server,
      'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN', onboarding_completed: false }) } },
      'GET /api/v1/gamification/level': { body: { data: makeLevel({ title_key: 'games_10' }) } },
    })
    const { container } = renderApp('/dashboard/profile')
    const banner = await screen.findByRole('region', { name: 'Personal information' }, wait)
    expect(await within(banner).findByText('Newcomer', undefined, wait)).toBeInTheDocument()
    expect(container.querySelector('.profile-hero__avatar .aura')).not.toBeNull()
  })

  it('sends the old achievements address here', async () => {
    mockServer(server)
    const { router } = renderApp('/dashboard/vocabulary/achievements')
    expect(await screen.findByRole('heading', { level: 1, name: 'Quests' }, wait)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard/quests')
  })
})
