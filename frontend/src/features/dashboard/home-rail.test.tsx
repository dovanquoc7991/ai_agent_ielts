import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProgressSummary, ScheduleItem } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makePlan, planReply } from '../../test/planHelpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 5000 }
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
const DAYS = [-6, -5, -4, -3, -2, -1, 0].map(day)
/** Today (the last day) has 15 minutes of study; the streak is 3 days (best 5). */
const summary: ProgressSummary = {
  range: 'all',
  from: null,
  to: `${DAYS[6]}T12:00:00+07:00`,
  timezone: 'Asia/Ho_Chi_Minh',
  tests_taken: { count: 0, previous: null },
  latest_band: null,
  skills: [],
  study: {
    total_seconds: 900,
    streak: { current: 3, longest: 5, freezes_available: 0 },
    by_day: DAYS.map((date, i) => ({ date, seconds: i === DAYS.length - 1 ? 900 : 0, attempts: 0 })),
  },
  history: [],
}
const goals = { target_band: 6.5, exam_date: null, study_purpose: null, current_level: null, daily_study_minutes: 60, weekly_study_minutes: 300, monthly_study_minutes: 1285 }
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const scheduleItem = (id: string, title: string, hours: number): ScheduleItem =>
  ({ id, kind: 'exam', title, starts_at: inHours(hours), ends_at: null, all_day: false, link: null }) as ScheduleItem

function server(extra: Record<string, ServerReply> = {}) {
  return mockServer({
    'GET /api/v1/me': { body: { data: makeUser({ learning_goals: goals }) } },
    'GET /api/v1/me/plan': planReply(makePlan('FREE', { FULL_MOCK: { used: 1 } })),
    'GET /api/v1/progress/summary': { body: { data: summary } },
    'GET /api/v1/attempts': { body: listOf([]) },
    'GET /api/v1/me/schedule': {
      body: { data: [scheduleItem('b', 'Full mock #6', 30), scheduleItem('a', 'Listening mock', 2), scheduleItem('past', 'Earlier test', -3)] },
    },
    ...extra,
  })
}
const rail = () => document.querySelector<HTMLElement>('.dash__rail')!
/** The rail mounts with the shell, after the session resolves. */
async function findRail() {
  await waitFor(() => expect(document.querySelector('.dash__rail')).not.toBeNull(), wait)
  return rail()
}
const findRegion = (name: string) => screen.findByRole('region', { name }, wait)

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

describe('Home right rail', () => {
  it("shows today's goal, the streak, up next and the plan from the server data", async () => {
    server()
    renderApp('/dashboard')

    const goal = await findRegion("Today's goal")
    expect(rail()).toContainElement(goal)
    // 15 of 60 minutes.
    expect(await within(goal).findByRole('progressbar', {}, wait)).toHaveAttribute('aria-valuenow', '25')

    const streak = await findRegion('Study streak')
    expect(within(streak).getByText('3-day streak')).toBeInTheDocument()

    const upNext = await findRegion('Up next')
    const titles = (await within(upNext).findAllByRole('listitem', {}, wait)).map((li) => li.querySelector('strong')?.textContent)
    // Future items only, nearest first.
    expect(titles).toEqual(['Listening mock', 'Full mock #6'])

    const plan = await findRegion('Usage & Limits')
    expect(plan.querySelectorAll('.quota-usage__bar').length).toBeGreaterThan(0)
    expect(within(plan).getByRole('link', { name: 'Upgrade' })).toHaveAttribute('href', '/packages')
    // Streak and Up next sit above Today's goal; the plan comes last.
    expect([...rail().querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['Study streak', 'Up next', "Today's goal", 'Usage & Limits'])
  })

  it('hides Upgrade on the top plan', async () => {
    server({ 'GET /api/v1/me/plan': planReply(makePlan('PREMIUM')) })
    renderApp('/dashboard')
    const plan = await findRegion('Usage & Limits')
    expect(within(plan).queryByRole('link', { name: 'Upgrade' })).toBeNull()
  })

  it('labels the Vietnamese status card Usage & Limits', async () => {
    window.localStorage.setItem('locale', 'vi')
    server()
    renderApp('/dashboard')
    const plan = await findRegion('Mức sử dụng & Giới hạn')
    expect(plan).toBeInTheDocument()
  })

  it('shows one dock entry per card when the rail is collapsed', async () => {
    window.localStorage.setItem('dash.railCollapsed', '1')
    server()
    renderApp('/dashboard')
    // FREE with one full test used: 0 + 3 + 5 tests left.
    expect(await within(await findRail()).findByRole('button', { name: 'Usage & Limits (8)' }, wait)).toBeInTheDocument()
    expect(within(rail()).getByRole('button', { name: 'Study streak (3)' })).toBeInTheDocument()
    expect(within(rail()).getByRole('button', { name: 'Up next (2)' })).toBeInTheDocument()
    expect(within(rail()).getByRole('button', { name: "Today's goal" })).toBeInTheDocument()
  })
})
