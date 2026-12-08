import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MyPlan } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makePlan, planReply } from '../../test/planHelpers'
import { renderApp } from '../../test/renderApp'
import { quotaLevel, quotaWarnings } from './quota'

const wait = { timeout: 5000 }

function dashboard(plan: MyPlan | null, extra: Record<string, unknown> = {}, user = makeUser()) {
  return mockServer({
    'GET /api/v1/me': { body: { data: user } },
    'GET /api/v1/me/plan': plan ? planReply(plan) : { status: 500, body: { message: 'x', code: 'server_error' } },
    ...(extra as Record<string, never>),
  })
}
const welcome = () => screen.findByRole('heading', { level: 1, name: 'Hi Ann' }, wait)

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US'])
})
afterEach(() => {
  window.localStorage.clear()
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('quota levels', () => {
  it('is exhausted at the limit (open attempts included), near from 80%, never for unlimited', () => {
    expect(quotaLevel({ limit: 5, used: 4, open: 1, remaining: 0 })).toBe('exhausted')
    expect(quotaLevel({ limit: 5, used: 4, open: 0, remaining: 1 })).toBe('near')
    expect(quotaLevel({ limit: 5, used: 3, open: 0, remaining: 2 })).toBe('ok')
    expect(quotaLevel({ limit: null, used: 900, open: 3, remaining: null })).toBe('ok')
    const warnings = quotaWarnings(makePlan('PLUS', { SKILL_TEST: { used: 40 }, PART_TEST: { used: 70 } }))
    expect(warnings).toEqual([
      { kind: 'PART_TEST', level: 'exhausted' },
      { kind: 'SKILL_TEST', level: 'near' },
    ])
  })
})

describe('quota banner in the customer dashboard', () => {
  it('warns when a quota is used up, lists the affected kinds, links to the plans and stays dismissed for the month', async () => {
    const user = userEvent.setup()
    dashboard(makePlan('FREE', { PART_TEST: { used: 4, open: 1 } }))
    renderApp('/dashboard')
    await welcome()
    const banner = (await screen.findByText('You have reached a monthly test limit', undefined, wait)).closest('.alert') as HTMLElement
    expect(within(banner).getByText('4 used + 1 in progress of 5 part tests this month')).toBeInTheDocument()
    expect(within(banner).queryByText(/full tests/)).toBeNull()
    expect(within(banner).getByText(/Your tests reset on Jan 1, 2027/)).toBeInTheDocument()
    expect(within(banner).getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/packages')

    await user.click(within(banner).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('You have reached a monthly test limit')).toBeNull()
    // Scoped to the signed-in user (id 1).
    expect(window.localStorage.getItem('quota-banner-dismissed.1')).toBe('2027-01-01T00:00:00+07:00')
    expect(window.localStorage.getItem('quota-banner-dismissed')).toBeNull()

    // Same quota month: still dismissed after a reload.
    cleanup()
    dashboard(makePlan('FREE', { PART_TEST: { used: 5 } }))
    renderApp('/dashboard')
    await welcome()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByText('You have reached a monthly test limit')).toBeNull()

    // A new month (different resets_at): it comes back.
    cleanup()
    dashboard({ ...makePlan('FREE', { PART_TEST: { used: 5 } }), resets_at: '2027-02-01T00:00:00+07:00' })
    renderApp('/dashboard')
    expect(await screen.findByText('You have reached a monthly test limit', undefined, wait)).toBeInTheDocument()
  })

  it('says the limit is close at 80% or more, and stays hidden below that, for unlimited plans and when the plan fails', async () => {
    dashboard(makePlan('PLUS', { PART_TEST: { used: 56 } }))
    renderApp('/dashboard')
    expect(await screen.findByText('You are close to your monthly test limit', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('56/70 part tests this month', { selector: '.quota-banner li' })).toBeInTheDocument()

    for (const plan of [makePlan('PLUS', { PART_TEST: { used: 55 } }), makePlan('PREMIUM', { PART_TEST: { used: 500 } }), null]) {
      cleanup()
      const server = dashboard(plan)
      renderApp('/dashboard')
      await welcome()
      await waitFor(() => expect(server.count('GET', '/api/v1/me/plan')).toBeGreaterThan(0))
      await new Promise((r) => setTimeout(r, 50))
      expect(document.querySelector('.quota-banner')).toBeNull()
    }
  })

  it('is not shown in the admin area', async () => {
    const server = dashboard(makePlan('FREE', { PART_TEST: { used: 5 } }), {}, makeUser({ role: 'ADMIN' }))
    renderApp('/admin')
    await screen.findByRole('heading', { level: 1 }, wait)
    await new Promise((r) => setTimeout(r, 50))
    expect(document.querySelector('.quota-banner')).toBeNull()
    expect(server.count('GET', '/api/v1/me/plan')).toBe(0)
  })
})
