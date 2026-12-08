import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProgressSummary } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { daysPerWeekOf, DEFAULT_GOALS, deriveGoals, effectiveGoals, presetFor, validateGoals } from './goals'

const wait = { timeout: 5000 }
const TITLE = 'What goal would you like to set today?'
const DAYS = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']
const summary: ProgressSummary = {
  range: 'week',
  from: DAYS[0],
  to: DAYS[6],
  timezone: 'Asia/Ho_Chi_Minh',
  tests_taken: { count: 0, previous: null },
  latest_band: null,
  skills: [],
  study: { total_seconds: 0, streak: { current: 0, longest: 0, freezes_available: 0 }, by_day: DAYS.map((date) => ({ date, seconds: 0, attempts: 0 })) },
  history: [],
}
const goalsOf = (over: Record<string, unknown> = {}) => ({
  target_band: null,
  exam_date: null,
  study_purpose: null,
  current_level: null,
  daily_study_minutes: null,
  weekly_study_minutes: null,
  monthly_study_minutes: null,
  ...over,
})

function server(extra: Record<string, ServerReply> = {}, user = makeUser()) {
  return mockServer({
    'GET /api/v1/me': { body: { data: user } },
    'GET /api/v1/progress/summary': { body: { data: summary } },
    'GET /api/v1/attempts': { body: listOf([]) },
    'GET /api/v1/exams': { body: listOf([]) },
    ...extra,
  })
}
const rail = () => document.querySelector<HTMLElement>('.dash__rail')!
const openFrom = async (user: ReturnType<typeof userEvent.setup>, region: HTMLElement) => {
  await user.click(within(region).getByRole('button', { name: 'Edit goals' }))
  return screen.findByRole('dialog', { name: TITLE }, wait)
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
})
afterEach(() => {
  window.localStorage.clear()
  resetViewport()
  vi.unstubAllGlobals()
})

describe('study goals logic', () => {
  it('maps daily minutes to presets and derives weekly and monthly goals from days per week', () => {
    expect(presetFor(30)).toBe('light')
    expect(presetFor(60)).toBe('steady')
    expect(presetFor(90)).toBe('focused')
    expect(presetFor(120)).toBe('boost')
    expect(presetFor(45)).toBeNull()
    // weekly = daily x days; monthly = weekly x 30 / 7, to a multiple of 5.
    expect(deriveGoals(60, 5)).toEqual({ daily: 60, weekly: 300, monthly: 1285 })
    expect(deriveGoals(30, 3)).toEqual({ daily: 30, weekly: 90, monthly: 385 })
    expect(daysPerWeekOf({ daily: 60, weekly: 300, monthly: 1285 })).toBe(5)
    expect(daysPerWeekOf(DEFAULT_GOALS)).toBeNull()
    expect(daysPerWeekOf({ daily: 60, weekly: 300, monthly: 1300 })).toBeNull()
  })

  it('uses the learner value where set and the defaults (60 / 480 / 1800) otherwise', () => {
    expect(effectiveGoals(undefined)).toEqual(DEFAULT_GOALS)
    expect(effectiveGoals(goalsOf({ daily_study_minutes: 90 }))).toEqual({ daily: 90, weekly: 480, monthly: 1800 })
  })

  it('checks whole minutes in range, weekly >= daily and monthly >= weekly', () => {
    expect(validateGoals({ daily: '60', weekly: '480', monthly: '1800' })).toEqual({})
    expect(validateGoals({ daily: '4', weekly: '480', monthly: '1800' }).daily).toBe('goals.errors.range.daily')
    expect(validateGoals({ daily: '60', weekly: '5041', monthly: '6000' }).weekly).toBe('goals.errors.range.weekly')
    expect(validateGoals({ daily: '60.5', weekly: '480', monthly: '1800' }).daily).toBe('goals.errors.range.daily')
    expect(validateGoals({ daily: '90', weekly: '60', monthly: '1800' }).weekly).toBe('goals.errors.weeklyBelowDaily')
    expect(validateGoals({ daily: '60', weekly: '480', monthly: '400' }).monthly).toBe('goals.errors.monthlyBelowWeekly')
  })
})

const pill = (dialog: HTMLElement, group: RegExp, name: string) =>
  within(within(dialog).getByRole('group', { name: group })).getByRole('button', { name })
const card = (dialog: HTMLElement, name: RegExp) => within(within(dialog).getByRole('group', { name: 'How much time a day?' })).getByRole('button', { name })
const closed = () => waitFor(() => expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull())

describe('goals dialog entry points', () => {
  it('opens from the Progress rail "My goal" card only: the Learning Activity and Skills Overview cards have no edit link', async () => {
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/progress')
    const dialog = await openFrom(user, await screen.findByRole('region', { name: 'My goal' }, wait))
    expect(within(dialog).getByRole('group', { name: 'Overall target band' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await closed()
    expect(within(screen.getByRole('region', { name: 'Learning Activity' })).queryByRole('button', { name: 'Edit goals' })).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Skills Overview' })).queryByRole('button', { name: 'Edit goals' })).toBeNull()
  })

  it('opens with focus on the dialog, not on the first choice card', async () => {
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/progress')
    const dialog = await openFrom(user, await screen.findByRole('region', { name: 'My goal' }, wait))
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toHaveAttribute('aria-pressed')
  })

  it('opens from the Library rail "Learning activity" card', async () => {
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/library')
    const activity = await within(document.body).findByRole('region', { name: 'Learning activity' }, wait)
    expect(rail().contains(activity)).toBe(true)
    expect(await openFrom(user, activity)).toBeInTheDocument()
  })
})

describe('goals dialog (casual)', () => {
  it('starts a learner without goals on Steady, 5 days a week, with the derived summary and the hero', async () => {
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/progress')
    const dialog = await openFrom(user, await screen.findByRole('region', { name: 'My goal' }, wait))
    expect(within(dialog).getByText('Your goals')).toBeInTheDocument()
    expect(within(dialog).getByText('Pick a pace that suits you. You can change it any time.', { selector: '.goals-hero__subtitle' })).toBeInTheDocument()
    expect(card(dialog, /Steady/)).toHaveAttribute('aria-pressed', 'true')
    expect(card(dialog, /Easy going/)).toHaveAttribute('aria-pressed', 'false')
    expect(pill(dialog, /How many days a week/, '5 days')).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByText('About 5h a week and 21h 25m a month. Sounds good.')).toBeInTheDocument()
    expect(pill(dialog, /Overall target band/, 'Not chosen')).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByText('Not choosing yet is fine, you can set it later.')).toBeInTheDocument()
    // The exact section is collapsed for a preset.
    expect(within(dialog).getByRole('button', { name: /Fine-tune/ })).toHaveAttribute('aria-expanded', 'false')
  })

  it('derives the goals from a card and a day pill, notes the band, and saves the derived numbers', async () => {
    const user = userEvent.setup()
    const saved = makeUser({ learning_goals: goalsOf({ daily_study_minutes: 90, weekly_study_minutes: 540, monthly_study_minutes: 2315, target_band: 7 }) })
    const srv = server({ 'PATCH /api/v1/me': { body: { data: saved } } })
    renderApp('/dashboard/progress')
    const dialog = await openFrom(user, await screen.findByRole('region', { name: 'My goal' }, wait))
    await user.click(card(dialog, /Focused/))
    expect(card(dialog, /Focused/)).toHaveAttribute('aria-pressed', 'true')
    expect(card(dialog, /Steady/)).toHaveAttribute('aria-pressed', 'false')
    await user.click(pill(dialog, /How many days a week/, '6 days'))
    expect(within(dialog).getByText('About 9h a week and 38h 35m a month. Sounds good.')).toBeInTheDocument()
    await user.click(pill(dialog, /Overall target band/, '7.0'))
    expect(within(dialog).getByText('Band 7.0: a goal to be proud of, and still realistic.')).toBeInTheDocument()
    // The top of the scale is offered too.
    await user.click(pill(dialog, /Overall target band/, '8.5'))
    expect(within(dialog).getByText(/^Band 8\.5:/)).toBeInTheDocument()
    await user.click(pill(dialog, /Overall target band/, '9.0'))
    expect(within(dialog).getByText(/^Band 9\.0:/)).toBeInTheDocument()
    await user.click(pill(dialog, /Overall target band/, '7.0'))
    // The exact fields follow the presets.
    await user.click(within(dialog).getByRole('button', { name: /Fine-tune/ }))
    expect(within(dialog).getByRole('spinbutton', { name: /Weekly goal/ })).toHaveValue(540)
    await user.click(within(dialog).getByRole('button', { name: 'Save goals' }))

    await waitFor(() => expect(srv.count('PATCH', '/api/v1/me')).toBe(1))
    expect(srv.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      daily_study_minutes: 90,
      weekly_study_minutes: 540,
      monthly_study_minutes: 2315,
      target_band: 7,
    })
    await closed()
    expect(await screen.findByText('Goals saved.')).toBeInTheDocument()
    // Every card uses the new goals at once.
    expect(within(screen.getByRole('region', { name: 'My goal' })).getByText(/0 \/ 90/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Learning Activity' })).getByText('0 min / 9h')).toBeInTheDocument()
    const listening = within(screen.getByRole('region', { name: 'Skills Overview' })).getByRole('heading', { level: 3, name: 'Listening' }).closest('.pr-skill-card') as HTMLElement
    expect(within(listening).getByText('7.0')).toBeInTheDocument()
  })

  it('opens hand-set goals as custom (no card, no day, section open); editing a field updates the presets both ways', async () => {
    const user = userEvent.setup()
    server({}, makeUser({ learning_goals: goalsOf({ daily_study_minutes: 45, weekly_study_minutes: 200, monthly_study_minutes: 900 }) }))
    renderApp('/dashboard/progress')
    const dialog = await openFrom(user, await screen.findByRole('region', { name: 'My goal' }, wait))
    const cards = within(within(dialog).getByRole('group', { name: 'How much time a day?' })).getAllByRole('button')
    expect(cards.every((c) => c.getAttribute('aria-pressed') === 'false')).toBe(true)
    expect(within(within(dialog).getByRole('group', { name: /How many days a week/ })).getAllByRole('button').every((p) => p.getAttribute('aria-pressed') === 'false')).toBe(true)
    expect(within(dialog).getByRole('button', { name: /Fine-tune/ })).toHaveAttribute('aria-expanded', 'true')
    expect(within(dialog).getByText('These minutes were set by hand, so no preset is selected.')).toBeInTheDocument()
    // Typing a preset value selects its card.
    const daily = within(dialog).getByRole('spinbutton', { name: /Daily goal/ })
    await user.clear(daily)
    await user.type(daily, '30')
    expect(card(dialog, /Easy going/)).toHaveAttribute('aria-pressed', 'true')
    // A day pill derives weekly and monthly into the fields.
    await user.click(pill(dialog, /How many days a week/, '3 days'))
    expect(within(dialog).getByRole('spinbutton', { name: /Weekly goal/ })).toHaveValue(90)
    expect(within(dialog).getByRole('spinbutton', { name: /Monthly goal/ })).toHaveValue(385)
    // Editing a field by hand deselects the day.
    await user.clear(within(dialog).getByRole('spinbutton', { name: /Monthly goal/ }))
    await user.type(within(dialog).getByRole('spinbutton', { name: /Monthly goal/ }), '400')
    expect(pill(dialog, /How many days a week/, '3 days')).toHaveAttribute('aria-pressed', 'false')
  })

  it('keeps a saved band outside the pill list as its own pill', async () => {
    const user = userEvent.setup()
    server({}, makeUser({ learning_goals: goalsOf({ target_band: 4.5 }) }))
    renderApp('/dashboard/progress')
    const dialog = await openFrom(user, await screen.findByRole('region', { name: 'My goal' }, wait))
    expect(pill(dialog, /Overall target band/, '4.5')).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByText('Your target: band 4.5.')).toBeInTheDocument()
  })

  it('validates the exact fields inline, opens the section and focuses the first error on save, and saves nothing', async () => {
    const user = userEvent.setup()
    const srv = server()
    renderApp('/dashboard/progress')
    const dialog = await openFrom(user, await screen.findByRole('region', { name: 'My goal' }, wait))
    await user.click(within(dialog).getByRole('button', { name: /Fine-tune/ }))
    const weekly = within(dialog).getByRole('spinbutton', { name: /Weekly goal/ })
    await user.clear(weekly)
    await user.type(weekly, '30')
    await user.tab()
    expect(within(dialog).getByText('The weekly goal must be at least the daily goal.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save goals' }))
    await waitFor(() => expect(weekly).toHaveFocus())
    expect(srv.count('PATCH', '/api/v1/me')).toBe(0)
  })

  it('shows 422 field errors in the exact section and stays open', async () => {
    const user = userEvent.setup()
    server({
      'PATCH /api/v1/me': {
        status: 422,
        body: { message: 'Invalid', code: 'validation_failed', errors: { monthly_study_minutes: ['The monthly goal is too large.'] } },
      },
    })
    renderApp('/dashboard/progress')
    const dialog = await openFrom(user, await screen.findByRole('region', { name: 'My goal' }, wait))
    await user.click(within(dialog).getByRole('button', { name: 'Save goals' }))
    expect(await within(dialog).findByText('The monthly goal is too large.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /Fine-tune/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('dialog', { name: TITLE })).toBeInTheDocument()
  })

  it('restores the defaults (60 / 480 / 1800, band unchanged), and "Not now" discards the edits', async () => {
    const user = userEvent.setup()
    const srv = server({}, makeUser({ learning_goals: goalsOf({ daily_study_minutes: 30, weekly_study_minutes: 90, monthly_study_minutes: 385, target_band: 6.5 }) }))
    renderApp('/dashboard/progress')
    const goal = await screen.findByRole('region', { name: 'My goal' }, wait)
    let dialog = await openFrom(user, goal)
    expect(card(dialog, /Easy going/)).toHaveAttribute('aria-pressed', 'true')
    expect(pill(dialog, /How many days a week/, '3 days')).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(dialog).getByRole('button', { name: 'Restore defaults' }))
    expect(card(dialog, /Steady/)).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByText('About 8h a week and 30h a month. Sounds good.')).toBeInTheDocument()
    expect(pill(dialog, /Overall target band/, '6.5')).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(dialog).getByRole('button', { name: 'Not now' }))
    await closed()
    expect(srv.count('PATCH', '/api/v1/me')).toBe(0)
    dialog = await openFrom(user, goal)
    expect(card(dialog, /Easy going/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('is written in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    const user = userEvent.setup()
    server({}, makeUser({ locale: 'vi' }))
    renderApp('/dashboard/progress')
    const goal = await screen.findByRole('region', { name: 'Mục tiêu của tôi' }, wait)
    await user.click(within(goal).getByRole('button', { name: 'Chỉnh sửa mục tiêu' }))
    const dialog = await screen.findByRole('dialog', { name: 'Hôm nay bạn muốn đặt mục tiêu gì?' }, wait)
    expect(within(dialog).getByRole('button', { name: /Đều đặn/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByText('Khoảng 5 giờ mỗi tuần và 21 giờ 25 phút mỗi tháng. Nghe ổn đấy.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Lưu mục tiêu' })).toBeInTheDocument()
  })
})
