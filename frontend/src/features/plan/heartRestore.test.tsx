import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameSession, GameSummary, HeartsBalance } from '../../api'
import en from '../../i18n/messages/en'
import vi_ from '../../i18n/messages/vi'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makePlan, planReply } from '../../test/planHelpers'
import { renderApp } from '../../test/renderApp'
import { formatClock, formatCountdown, formatLeft } from './heartTime'

const wait = { timeout: 8000 }
vi.setConfig({ testTimeout: 30000 })
const G = '/api/v1/vocabulary/games'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  resetViewport()
})
beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  window.localStorage.clear()
})

const plan = (hearts: Partial<HeartsBalance> = {}) => {
  const p = makePlan('FREE')
  p.hearts = { ...p.hearts, used_today: 2, remaining: 3, next_heart_at: new Date(Date.now() + 42 * 60_000 + 18_000).toISOString(), ...hearts }
  return p
}
const shell = (extra: Record<string, ServerReply> = {}) =>
  mockServer({
    'GET /api/v1/auth/session': { body: { data: makeUser() } },
    'GET /api/v1/account/overview': {
      body: { data: { active_packages_count: 0, active_package: null, tests_remaining: { limited: 0, has_unlimited: false }, nearest_expiry: null, total_orders: 0, recent_transactions: [] } },
    },
    'GET /api/v1/vocabulary/settings': { body: { data: { daily_new_cards: 10, accent: 'en-AU', show_vi: true, sound: false, speech_rate: 1 } } },
    ...extra,
  })
const popover = async () => {
  const rail = await screen.findByRole('complementary', {}, wait)
  await within(rail).findByRole('group', { name: /hearts remaining/ }, wait)
  return rail.querySelector<HTMLElement>('.dash__hearts-popover')!
}

describe('heart time formats', () => {
  it('formats the countdown as mm:ss under an hour and "1h 05m" from an hour', () => {
    expect(formatCountdown(42 * 60_000 + 18_000)).toBe('42:18')
    expect(formatCountdown(59 * 60_000 + 59_000)).toBe('59:59')
    expect(formatCountdown(65 * 60_000)).toBe('1h 05m')
    expect(formatCountdown(-5)).toBe('00:00')
    expect(formatLeft(6 * 3_600_000 + 12 * 60_000)).toBe('6h 12m')
    expect(formatLeft(42 * 60_000)).toBe('42m')
    expect(formatClock('2027-01-01T00:00:00+07:00', 'Asia/Ho_Chi_Minh', 'en')).toBe('00:00')
  })

  it('has the heart-restore copy in Vietnamese as well as English', () => {
    const keys = (o: Record<string, unknown>, prefix = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v !== null ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`]))
    const get = (o: unknown, path: string) => path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown> | undefined)?.[k], o)
    const wanted = [...keys(en.heartRestore as Record<string, unknown>, 'heartRestore.'), ...Object.keys(en.nav).filter((k) => /^heartsRestore|^heartsNext|^heartsRefill|^heartsUpdating/.test(k)).map((k) => `nav.${k}`)]
    expect(wanted.length).toBeGreaterThan(20)
    for (const key of wanted) expect(get(vi_, key), key).toEqual(expect.any(String))
  })
})

describe('hearts window: countdown and restore button', () => {
  it('shows the countdown, the refill time and the available restore button', async () => {
    setViewport(1440)
    shell({ 'GET /api/v1/me/plan': planReply(plan()) })
    renderApp('/dashboard')
    const box = await popover()
    const timer = await within(box).findByRole('timer', undefined, wait)
    expect(timer).toHaveAttribute('aria-live', 'off')
    expect(timer).toHaveAccessibleName('A heart restores in about 43 min')
    expect(timer).toHaveTextContent(/A heart restores in 4[12]:\d\d/)
    expect(box).toHaveTextContent(/All hearts refill at 00:00 \(in /)
    const button = within(box).getByRole('button', { name: /Practice to restore hearts/ })
    expect(button).toBeEnabled()
    expect(button).toHaveTextContent('Practice to restore hearts')
    expect(button).not.toHaveTextContent('quick questions')
  })

  it('disables the button when today\'s restores are used', async () => {
    setViewport(1440)
    const p = plan()
    p.hearts.restore = { eligible: true, restored_today: 3, restore_cap: 3, items: 8, need_correct: 7 }
    shell({ 'GET /api/v1/me/plan': planReply(p) })
    renderApp('/dashboard')
    const box = await popover()
    expect(within(box).getByRole('button', { name: /Practice to restore hearts/ })).toBeDisabled()
    expect(within(box).getByRole('button', { name: /Practice to restore hearts/ })).toBeDisabled()
  })

  it('still offers the button when there are too few mistakes', async () => {
    setViewport(1440)
    const p = plan()
    p.hearts.restore = { eligible: false, restored_today: 0, restore_cap: 3, items: 8, need_correct: 7 }
    shell({ 'GET /api/v1/me/plan': planReply(p) })
    renderApp('/dashboard')
    const box = await popover()
    expect(within(box).getByRole('button', { name: /Practice to restore hearts/ })).toBeEnabled()
  })

  it('hides the restore control and the countdown when hearts are full, and for unlimited plans', async () => {
    setViewport(1440)
    shell({ 'GET /api/v1/me/plan': planReply(makePlan('FREE')) })
    renderApp('/dashboard')
    const box = await popover()
    expect(box.querySelector('.dash__hearts-restore, [role="timer"]')).toBeNull()
    cleanup()
    shell({ 'GET /api/v1/me/plan': planReply(makePlan('PLUS')) })
    renderApp('/dashboard')
    const rail = await screen.findByRole('complementary', {}, wait)
    await within(rail).findByRole('group', { name: 'Unlimited hearts' }, wait)
    expect(rail.querySelector('.dash__hearts-restore, [role="timer"]')).toBeNull()
  })

  it('offers the button in the phone bottom sheet too', async () => {
    setViewport(390, false, 844)
    shell({ 'GET /api/v1/me/plan': planReply(plan({ remaining: 0, used_today: 5 })) })
    const user = userEvent.setup()
    renderApp('/dashboard')
    const bar = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.dash__bar')
      if (!el) throw new Error('no bar')
      return el
    }, wait)
    await user.click(await within(bar).findByRole('button', { name: '0 of 5 hearts remaining' }, wait))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('timer')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /Practice to restore hearts/ })).toBeEnabled()
  })

  it('reads the plan again at zero and announces a heart that came back', async () => {
    setViewport(1440)
    let reads = 0
    const server = shell({
      'GET /api/v1/me/plan': () => {
        reads += 1
        return reads === 1
          ? planReply(plan({ next_heart_at: new Date(Date.now() + 1500).toISOString() }))
          : planReply(plan({ remaining: 4, used_today: 1, next_heart_at: new Date(Date.now() + 3_600_000).toISOString() }))
      },
    })
    renderApp('/dashboard')
    const box = await popover()
    expect(await within(box).findByRole('timer', undefined, wait)).toHaveTextContent(/00:0\d/)
    await within(await screen.findByRole('complementary')).findByRole('group', { name: '4 of 5 hearts remaining' }, wait)
    expect(server.calls.filter((c) => c.path === '/api/v1/me/plan').length).toBeGreaterThanOrEqual(2)
    const toast = await screen.findByText('A heart is back', undefined, wait)
    expect(toast).toBeInTheDocument()
    expect(screen.getByText('You now have 4 of 5 hearts')).toBeInTheDocument()
    expect(within(await screen.findByRole('complementary')).getByRole('timer')).toHaveTextContent('A heart restores in 1h 00m')
  })

  it('does not announce anything on the first load', async () => {
    setViewport(1440)
    shell({ 'GET /api/v1/me/plan': planReply(plan()) })
    renderApp('/dashboard')
    await popover()
    expect(screen.queryByText('A heart is back')).toBeNull()
  })
})

const round = (position: number) => ({ position, answered: false, kind: 'CHOICE' as const, direction: 'WORD_TO_MEANING' as const, prompt: 'lexeme', pos: 'noun', options: ['one', 'two', 'three', 'four'] })
const restoreSession = (over: Partial<GameSession> = {}): GameSession => ({
  id: 'R1', game: 'MULTIPLE_CHOICE', difficulty: 'NORMAL', source_kind: 'MISTAKES', source_ref: null, status: 'ACTIVE', round_count: 1,
  started_at: '2026-12-15T10:00:00Z', expires_at: '2026-12-15T11:00:00Z', finished_at: null, rounds: [round(1)], purpose: 'HEART_RESTORE', need_correct: 1, ...over,
} as unknown as GameSession)
const summary = (won: boolean): { body: { data: GameSummary } } => ({
  body: {
    data: {
      ...restoreSession({ status: 'FINISHED' }), answered: 1, correct_count: won ? 1 : 0, accuracy: won ? 1 : 0, score: 0, duration_ms: 3000,
      xp_awarded: 0, xp: { xp_total: 0, level: 1, xp_to_next: 100 }, missed: won ? [] : [{ position: 1, term: 'lexeme' }],
      restore: {
        passed: won, hearts_awarded: won ? 1 : 0, need_correct: 1,
        hearts: { ...plan({ remaining: won ? 4 : 3, used_today: won ? 1 : 2 }).hearts, restore: { eligible: true, restored_today: 1, restore_cap: 3, items: 8, need_correct: 1 } },
      },
    } as unknown as GameSummary,
  },
})
const answer = (correct: boolean) => ({ body: { data: { position: 1, correct, correct_answer: { index: 1, text: 'two' }, explanation: null, pairs_correct: null, duplicate: false } } })

describe('restore game', () => {
  const play = async (won: boolean, opts: { need?: number; noXp?: boolean } = {}) => {
    setViewport(1440)
    const sess = restoreSession({ need_correct: opts.need ?? 1 })
    const done = summary(won)
    if (opts.noXp) {
      delete (done.body.data as unknown as Record<string, unknown>).xp
      delete (done.body.data as unknown as Record<string, unknown>).xp_awarded
    }
    const server = shell({
      'GET /api/v1/me/plan': planReply(plan()),
      [`POST ${G}`]: { status: 201, body: { data: sess } },
      [`GET ${G}/R1`]: { body: { data: sess } },
      [`POST ${G}/R1/answer`]: answer(won),
      [`POST ${G}/R1/finish`]: done,
    })
    const user = userEvent.setup()
    renderApp('/dashboard')
    const box = await popover()
    await user.click(within(box).getByRole('button', { name: /Practice to restore hearts/ }))
    await waitFor(() => expect(server.calls.filter((c) => c.method === 'POST' && c.path === G)).toHaveLength(1), wait)
    expect(server.calls.find((c) => c.method === 'POST' && c.path === G)!.body).toEqual({ restore: true })
    expect(await screen.findByText('Heart practice', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText(`Get ${opts.need ?? 1} right to win a heart`)).toBeInTheDocument()
    expect(screen.queryByText(/XP/)).toBeNull()
    await user.click(await screen.findByRole('button', { name: /two/ }, wait))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await user.click(await screen.findByRole('button', { name: 'See results' }, wait))
    return server
  }

  it('starts from the button, plays a game session and announces the won heart', async () => {
    const server = await play(true)
    expect(await screen.findByRole('heading', { level: 1, name: 'Heart restored' }, wait)).toBeInTheDocument()
    expect(screen.getByText('+1 heart')).toBeInTheDocument()
    expect(screen.getAllByText('You now have 4 of 5 hearts').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('link', { name: 'Back to practice' })).toHaveAttribute('href', '/dashboard/practice')
    expect(screen.getByRole('button', { name: 'Practise again' })).toBeInTheDocument()
    expect(screen.queryByText(/XP/)).toBeNull()
    // The balance is read again after the finish, and the time notice does not repeat the restore notice.
    await waitFor(() => expect(server.calls.filter((c) => c.path === '/api/v1/me/plan').length).toBeGreaterThanOrEqual(2), wait)
    expect(screen.queryByText('A heart is back')).toBeNull()
  })

  it('renders the result when the summary has no xp, and reads the pass line from the session', async () => {
    await play(true, { need: 4, noXp: true })
    expect(await screen.findByRole('heading', { level: 1, name: 'Heart restored' }, wait)).toBeInTheDocument()
    expect(screen.queryByText(/XP/)).toBeNull()
  })

  it('shows the score, the keys of missed words and Try again when the pass line is missed', async () => {
    await play(false)
    expect(await screen.findByRole('heading', { level: 1, name: 'Not this time' }, wait)).toBeInTheDocument()
    expect(screen.getByText('0 of 1. You need 1 to win a heart.')).toBeInTheDocument()
    expect(screen.getByText('lexeme')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('A heart is back')).toBeNull()
  })

  it.each([
    ['not_needed', 422, 'Your hearts are full'],
    ['no_mistakes', 422, 'You have no mistakes to practise yet'],
    ['restore_cap_reached', 422, "You have used today's restores. A heart will come back"],
  ])('answers a refused start (%s) with a friendly message and no navigation', async (reason, status, text) => {
    setViewport(1440)
    shell({
      'GET /api/v1/me/plan': planReply(plan()),
      [`POST ${G}`]: { status, body: { message: 'x', reason } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard')
    const box = await popover()
    await user.click(within(box).getByRole('button', { name: /Practice to restore hearts/ }))
    expect(await screen.findByText(new RegExp(text), undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('complementary')).toBeInTheDocument()
  })

  it('shows a generic error when the start fails', async () => {
    setViewport(1440)
    shell({ 'GET /api/v1/me/plan': planReply(plan()), [`POST ${G}`]: { status: 500, body: { message: 'boom' } } })
    const user = userEvent.setup()
    renderApp('/dashboard')
    await user.click(within(await popover()).getByRole('button', { name: /Practice to restore hearts/ }))
    expect(await screen.findByText('The practice could not be started. Please try again.', undefined, wait)).toBeInTheDocument()
  })
})
