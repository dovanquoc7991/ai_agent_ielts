import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockApi, renderApp } from '../test/renderApp'
import { makePlan, planReply } from '../test/planHelpers'

const settings = { data: { site_name: 'Test Site' } }
const signedInUser = {
  id: 1,
  name: 'Ann Lee',
  email: 'ann@example.test',
  phone: null,
  locale: null,
  email_verified: true,
  email_verified_at: '2026-11-28T10:00:00+00:00',
  created_at: '2026-11-28T10:00:00+00:00',
}
beforeEach(() => {
  mockApi({
    '/api/v1/settings/public': { body: settings },
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('router', () => {
  it('renders home with the site name from settings, plus skip link and landmarks', async () => {
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Test Site' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
  })

  it('renders the Basic, Plus and Premium pricing plans', async () => {
    renderApp('/packages')
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose the plan that fits your IELTS journey' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Basic' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Plus' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Premium' })).toBeInTheDocument()
  })

  it('renders plans independently of the legacy package catalog', async () => {
    mockApi({
      '/api/v1/settings/public': { body: { data: {} } },
      '/api/v1/packages': {
        status: 500,
        body: { message: 'Server Error', code: 'server_error', request_id: 'req-legacy-catalog' },
      },
    })
    renderApp('/packages')
    expect(await screen.findByRole('article', { name: 'Premium' })).toBeInTheDocument()
    expect(screen.queryByText('req-legacy-catalog')).toBeNull()
  })

  it('redirects legacy package detail URLs to the pricing page', async () => {
    const { unmount } = renderApp('/packages/api-pack')
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose the plan that fits your IELTS journey' })).toBeInTheDocument()
    unmount()
    renderApp('/packages/missing')
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose the plan that fits your IELTS journey' })).toBeInTheDocument()
  })

  it('renders the 404 page for unknown routes', async () => {
    renderApp('/definitely/not/here')
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse plans' })).toBeInTheDocument()
  })

  it('redirects legacy order URLs to the dashboard without commerce requests', async () => {
    const api = mockApi({
      '/api/v1/settings/public': { body: settings },
      '/api/v1/me': {
        body: {
          data: {
            id: 1,
            name: 'Ann Lee',
            email: 'ann@example.test',
            phone: null,
            locale: null,
            role: 'CUSTOMER',
            email_verified: true,
            email_verified_at: '2026-11-28T10:00:00+00:00',
            created_at: '2026-11-28T10:00:00+00:00',
          },
        },
      },
      '/api/v1/account/overview': { body: { data: { plan: {}, vocabulary: {} } } },
      '/api/v1/me/plan': planReply(makePlan('FREE')),
    })
    renderApp('/dashboard/orders')
    expect(await screen.findByRole('navigation', { name: 'Dashboard navigation' })).toBeInTheDocument()
    expect(api.mock.calls.map(([url]) => String(url)).some((url) => /\/api\/v1\/(cart|checkout|account\/orders|account\/payments)/.test(url))).toBe(false)
  })

  it('from the dashboard account menu, "Billing & subscription" goes to the pricing page', async () => {
    mockApi({
      '/api/v1/settings/public': { body: settings },
      '/api/v1/me': { body: { data: { ...signedInUser, role: 'CUSTOMER' } } },
      '/api/v1/account/overview': { body: { data: { plan: {}, vocabulary: {} } } },
      '/api/v1/me/plan': planReply(makePlan('FREE')),
    })
    const app = renderApp('/dashboard')
    await screen.findByRole('navigation', { name: 'Dashboard navigation' })
    // jsdom has no matchMedia, so the shell is in drawer mode: open the sidebar first.
    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
    const drawer = await screen.findByRole('dialog', { name: 'Dashboard navigation' })
    await userEvent.click(within(drawer).getByRole('button', { name: 'Account actions' }))
    const item = await screen.findByRole('menuitem', { name: 'Billing & subscription' })
    expect(screen.queryByRole('menuitem', { name: 'Back to site' })).toBeNull()
    expect(item).toHaveAttribute('href', '/packages')
    await userEvent.click(item)
    await waitFor(() => expect(app.router.state.location.pathname).toBe('/packages'))
    expect(screen.queryByRole('dialog', { name: 'Choose a plan' })).toBeNull()
  })

  it.each([
    ['CUSTOMER', 'Dashboard', '/dashboard'],
    ['ADMIN', 'Admin', '/admin'],
  ])('the public header nav replaces Home with the %s landing for signed-in users', async (role, label, href) => {
    mockApi({
      '/api/v1/settings/public': { body: settings },
      '/api/v1/me': { body: { data: { ...signedInUser, role } } },
    })
    renderApp('/about')
    await screen.findByRole('button', { name: 'Ann, account menu' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('href', href)
    expect(within(nav).queryByRole('link', { name: 'Home' })).toBeNull()
  })

  it('the public header nav shows Home for guests', async () => {
    mockApi({ '/api/v1/settings/public': { body: settings }, '/api/v1/me': { status: 401, body: { message: 'x' } } })
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/#top')
  })

  it('moves focus to main after client-side navigation', async () => {
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'Test Site' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    await userEvent.click(within(nav).getByRole('link', { name: 'Pricing' }))
    await screen.findByRole('heading', { level: 1, name: /pricing|plan|package/i })
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
  })

  it('mounts the health page at /status', async () => {
    mockApi({ '/api/health': { body: { status: 'ok', time: '2026-11-28T10:15:30+00:00' } } })
    renderApp('/status')
    expect(await screen.findByText(/Status: ok/)).toBeInTheDocument()
  })

  it('serves the gallery at /dev/ui in dev/test mode', async () => {
    renderApp('/dev/ui')
    expect(await screen.findByRole('navigation', { name: 'Components' })).toBeInTheDocument()
    expect(import.meta.env.DEV).toBe(true)
  })
})
