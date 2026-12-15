import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import type { Leaderboard, LeaderboardEntry } from '../../api'
import { makeUser, mockServer } from '../../test/authHelpers'
import { AVATAR_PRESET_ASSETS } from '../../components/ui/avatarAssets'
import { EMOJI } from '../../components/ui/emojiAssets'
import { makeLevel } from '../../test/gamificationHelpers'
import { renderApp } from '../../test/renderApp'
import { resetViewport, setViewport } from '../../test/helpers'

const wait = { timeout: 5000 }
const later = () => new Date(Date.now() + (2 * 24 + 3) * 3_600_000).toISOString()

const entry = (rank: number, over: Partial<LeaderboardEntry> = {}): LeaderboardEntry => ({
  rank, key: `key-${rank}`, nickname: `Player ${rank}`, code: `C${rank}`, avatar_url: null, avatar_id: null, avatar_emoji: null, level: 3, aura_tier: 0, xp: 1000 - rank * 10, is_me: false, ...over,
})

const board = (over: Partial<Leaderboard> = {}): Leaderboard => ({
  period: 'week',
  ends_at: later(),
  entries: [1, 2, 3, 4, 5].map((rank) => ({
    ...entry(rank, rank === 4 ? { nickname: null, code: 'AB12' } : rank === 5 ? { is_me: true } : {}),
    rank_change: rank === 4 ? -1 : rank === 5 ? 2 : null,
  })),
  me: { rank: 5, xp: 950, rank_change: 2, xp_to_next_rank: 11 },
  ...over,
})

const boards: Record<string, Leaderboard> = {
  day: board({ period: 'day', entries: [], me: { rank: null, xp: 0, rank_change: null, xp_to_next_rank: null } }),
  week: board(),
  all: board({ period: 'all', ends_at: null }),
}

const server = {
  'GET /api/v1/me': { body: { data: makeUser() } },
  'GET /api/v1/gamification/level': { body: { data: makeLevel() } },
  'GET /api/v1/leaderboard': (url: URL) => ({ body: { data: boards[url.searchParams.get('period')!] } }),
  'GET /api/v1/leaderboard/last-week': { body: { data: { week_start: '2026-12-07', week_end: '2026-12-13', entries: [entry(1, { nickname: 'Champ' })] } } },
}

const open = async () => {
  const view = renderApp('/dashboard/leaderboard')
  await screen.findByRole('heading', { level: 1, name: 'Leaderboard' }, wait)
  return view
}
const you = () => screen.findByRole('region', { name: 'Your rank' }, wait)
const tab = (name: string) => userEvent.click(screen.getByRole('tab', { name }))

describe('LeaderboardPage', () => {
  afterEach(async () => {
    cleanup()
    resetViewport()
    await new Promise((resolve) => setTimeout(resolve, 50))
  })

  it('opens on this week: countdown, podium, the rest, rank changes, you and last week', async () => {
    const api = mockServer(server)
    await open()
    expect(screen.getByRole('tab', { name: 'This week' })).toHaveAttribute('aria-selected', 'true')
    const podium = await screen.findByRole('list', { name: 'Top 3' }, wait)
    expect(within(podium).getAllByRole('listitem').map((li) => li.querySelector('.lb-name')?.textContent)).toEqual([
      'Player 1', 'Player 2', 'Player 3',
    ])
    expect(screen.getByText(/^Ends in 2d \dh \(GMT\+7\)$/)).toBeInTheDocument()
    const rows = within(screen.getByRole('list', { name: 'Other ranks' })).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Learner #AB12')
    expect(rows[0]).toHaveTextContent('Down 1')
    expect(rows[1]).toHaveTextContent('Up 2')
    expect(rows[1]).toHaveClass('is-me')
    const me = await you()
    expect(me).toHaveTextContent('950 XP')
    expect(await screen.findByRole('region', { name: 'Last week\'s winners' }, wait)).toHaveTextContent('Champ')
    expect(screen.queryByText(/Review XP counts/)).toBeNull()
    expect(api.calls.some((c) => c.path === '/api/v1/leaderboard?period=week')).toBe(true)
  })

  it('shows today with an empty board and an unranked learner', async () => {
    mockServer(server)
    await open()
    await tab('Today')
    expect(await screen.findByRole('heading', { name: 'No one is ranked yet' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your rank' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Top 3' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Last week\'s winners' })).toBeNull()
  })

  it('shows the all-time board with no countdown', async () => {
    mockServer(server)
    await open()
    await tab('All time')
    expect(await screen.findByRole('list', { name: 'Top 3' }, wait)).toBeInTheDocument()
    expect(screen.queryByText(/GMT\+7/)).toBeNull()
  })

  it('puts the learner\'s standing in the right rail on a wide screen', async () => {
    setViewport(1280)
    mockServer(server)
    await open()
    const card = await screen.findByRole('region', { name: 'Where you stand now' }, wait)
    expect(card.closest('.dash__rail')).not.toBeNull()
    expect(card).toHaveTextContent('Rank 5')
    expect(within(within(card).getByRole('list', { name: 'Practice to climb' })).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/dashboard/practice/vocabulary', '/dashboard/practice/games', '/dashboard/practice/spelling', '/dashboard/library',
    ])
    expect(screen.queryByRole('region', { name: 'Your rank' })).toBeNull()
    await tab('Today')
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Where you stand now' })).toBeNull(), wait)
  })

  it('shows the medal on the collapsed right rail', async () => {
    setViewport(1280)
    window.localStorage.setItem('dash.railCollapsed', '1')
    mockServer(server)
    await open()
    const trigger = await screen.findByRole('button', { name: 'Where you stand now' }, wait)
    expect(trigger.querySelector('.lb-medal--mini')).toHaveTextContent('Rank 5')
  })

  it('rings the avatars of learners who show an aura', async () => {
    const entries = [1, 2].map((rank) => ({ ...entry(rank, { aura_tier: rank === 1 ? 3 : 0 }), rank_change: null }))
    mockServer({ ...server, 'GET /api/v1/leaderboard': { body: { data: board({ entries }) } } })
    await open()
    const rows = within(await screen.findByRole('list', { name: 'Ranking' }, wait)).getAllByRole('listitem')
    expect(rows.map((r) => r.querySelector('.aura')?.getAttribute('data-tier') ?? null)).toEqual(['3', null])
    // Three or fewer: no podium.
    expect(screen.queryByRole('list', { name: 'Top 3' })).toBeNull()
  })

  it('colours entries by their rank change, and the own entry apart', async () => {
    const entries = [2, -1, 0, 5].map((change, i) => ({ ...entry(i + 1, { is_me: i === 3 }), rank_change: change }))
    mockServer({ ...server, 'GET /api/v1/leaderboard': { body: { data: board({ entries }) } } })
    await open()
    const podium = within(await screen.findByRole('list', { name: 'Top 3' }, wait)).getAllByRole('listitem')
    // Read in rank order.
    expect(podium.map((li) => li.getAttribute('data-tone'))).toEqual(['up', 'down', null])
    expect(document.querySelector('.lb-row')).toHaveAttribute('data-tone', 'me')
  })

  it('shows the small weekly board on the quests rail, with the own row below the top places', async () => {
    setViewport(1280)
    const entries = [1, 2, 3, 4, 5, 6].map((rank) => ({ ...entry(rank, { is_me: rank === 6 }), rank_change: 0 }))
    const week = board({ entries, me: { rank: 6, xp: 940, rank_change: 0, xp_to_next_rank: 11 } })
    mockServer({ ...server, 'GET /api/v1/leaderboard': (url: URL) => ({ body: { data: url.searchParams.get('period') === 'day' ? boards.day : week } }) })
    renderApp('/dashboard/quests')
    const card = await screen.findByRole('region', { name: 'Leaderboard' }, wait)
    expect(card.closest('.dash__rail')).not.toBeNull()
    const rows = within(card).getAllByRole('listitem')
    expect(rows).toHaveLength(6)
    expect(rows[5]).toHaveTextContent('Player 6')
    expect(rows[5]).toHaveAttribute('data-tone', 'me')
    expect(within(card).getByRole('link', { name: 'See the full board' })).toHaveAttribute('href', '/dashboard/leaderboard')
    await userEvent.click(within(card).getByRole('tab', { name: 'Today' }))
    expect(within(card).queryAllByRole('listitem')).toHaveLength(0)
    expect(card).toHaveTextContent('No XP yet today.')
  })

  it('shows an error with a retry that reads again', async () => {
    let fail = true
    mockServer({
      ...server,
      'GET /api/v1/leaderboard': () => (fail ? { status: 500, body: { message: 'Board is down', code: 'server_error' } } : { body: { data: board() } }),
    })
    await open()
    expect(await screen.findByText('Board is down', undefined, wait)).toBeInTheDocument()
    fail = false
    // Scoped to the page: the header's heart balance has its own retry.
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('list', { name: 'Top 3' }, wait)).toBeInTheDocument()
  })

  it('draws preset and emoji avatars in the podium and the list', async () => {
    const entries = [1, 2, 3, 4].map((rank) =>
      entry(rank, rank % 2 ? { avatar_id: 'portrait-03' } : { avatar_emoji: 'hamster' }),
    )
    mockServer({
      ...server,
      'GET /api/v1/leaderboard': { body: { data: board({ entries: entries.map((e) => ({ ...e, rank_change: null })) }) } },
    })
    await open()
    const pictures = (name: string) =>
      within(screen.getByRole('list', { name }))
        .getAllByRole('listitem')
        .map((li) => li.querySelector('.avatar img')?.getAttribute('src'))
    await screen.findByRole('list', { name: 'Top 3' }, wait)
    expect(pictures('Top 3')).toEqual([AVATAR_PRESET_ASSETS['portrait-03'], EMOJI.hamster, AVATAR_PRESET_ASSETS['portrait-03']])
    expect(pictures('Other ranks')).toEqual([EMOJI.hamster])
  })

  it('speaks Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer(server)
    renderApp('/dashboard/leaderboard')
    expect(await screen.findByRole('heading', { level: 1, name: 'Bảng xếp hạng' }, wait)).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Hôm nay', 'Tuần này', 'Tổng'])
  })
})
