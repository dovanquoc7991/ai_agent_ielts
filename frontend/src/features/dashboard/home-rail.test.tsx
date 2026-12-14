import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  it("shows the streak in the rail header, today's goal and up next, without a usage card", async () => {
    server()
    renderApp('/dashboard')

    const streakTrigger = await within(await findRail()).findByRole('button', { name: 'Study streak (3)' }, wait)
    expect(streakTrigger.closest('.dash__rail-top')).not.toBeNull()
    expect(streakTrigger.querySelector('.rail-dock__inline-count')).toHaveTextContent('3')
    vi.spyOn(streakTrigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(800, 20, 80, 44))
    await userEvent.setup().hover(streakTrigger)
    const streak = await findRegion('Study streak')
    expect(within(streak).getByText('3-day streak')).toBeInTheDocument()
    expect(streak.closest<HTMLElement>('.rail-dock__popover')).toHaveStyle({ top: '72px' })

    const goal = await findRegion("Today's goal")
    expect(rail()).toContainElement(goal)
    // 15 of 60 minutes.
    expect(await within(goal).findByRole('progressbar', {}, wait)).toHaveAttribute('aria-valuenow', '25')

    const upNext = await findRegion('Up next')
    const titles = (await within(upNext).findAllByRole('listitem', {}, wait)).map((li) => li.querySelector('strong')?.textContent)
    // Future items only, nearest first.
    expect(titles).toEqual(['Listening mock', 'Full mock #6'])

    expect(screen.queryByRole('region', { name: 'Usage & Limits' })).toBeNull()
    expect([...rail().querySelectorAll('.dash__rail-body h2')].map((h) => h.textContent)).toEqual(['Up next', "Today's goal"])
  })

  it('shows the home card entries in the dock when the rail is collapsed', async () => {
    window.localStorage.setItem('dash.railCollapsed', '1')
    server()
    renderApp('/dashboard')
    const currentRail = await findRail()
    const dock = currentRail.querySelector<HTMLElement>('.dash__rail-dock')!
    expect(within(currentRail).queryByRole('button', { name: /Usage & Limits/ })).toBeNull()
    expect(await within(dock).findByRole('button', { name: 'Up next (2)' }, wait)).toBeInTheDocument()
    expect(await within(dock).findByRole('button', { name: "Today's goal" }, wait)).toBeInTheDocument()
    expect(within(dock).queryByRole('button', { name: /Study streak/ })).toBeNull()
  })
})
