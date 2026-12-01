import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../test/authHelpers'
import { listOf, makePackage, polyfillDialog } from '../test/helpers'
import { renderApp } from '../test/renderApp'
import { resetThrottlesForTests } from '../features/auth/throttle'

/** Home ("/") routing through HomeRoute: guests see the overview, signed-in users their landing. */

const SESSION = 'GET /api/v1/auth/session'
const overview = {
  body: {
    data: {
      active_packages_count: 0,
      active_package: null,
      tests_remaining: { limited: 0, has_unlimited: false },
      nearest_expiry: null,
      total_orders: 0,
      recent_transactions: [],
    },
  },
}
const publicApi = {
  'GET /api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } },
  'GET /api/v1/packages': { body: listOf([makePackage()]) },
  'GET /api/v1/faqs': { body: { data: [] } },
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  window.localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('HomeRoute', () => {
  it('shows the overview page to a guest at "/"', async () => {
    mockServer({ ...publicApi, [SESSION]: { body: { data: null } } })
    const { router } = renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Test Site' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '4 steps to master IELTS with us' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
  })

  it('sends a signed-in CUSTOMER from "/" to /dashboard (replace)', async () => {
    mockServer({
      ...publicApi,
      [SESSION]: { body: { data: makeUser() } },
      'GET /api/v1/account/overview': overview,
    })
    const { router } = renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome back, Ann' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(screen.queryByRole('heading', { name: '4 steps to master IELTS with us' })).toBeNull()
  })

  it('sends a signed-in ADMIN from "/" to /admin', async () => {
    mockServer({ ...publicApi, [SESSION]: { body: { data: makeUser({ role: 'ADMIN' }) } } })
    const { router } = renderApp('/')
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'))
    expect(screen.queryByRole('heading', { name: '4 steps to master IELTS with us' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Welcome back, Ann' })).toBeNull()
  })

  it('shows a skeleton (no overview, no dashboard) while the session probe is pending', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (url.pathname === '/api/v1/auth/session') {
        await gate
        return Response.json({ data: makeUser() })
      }
      if (url.pathname === '/api/v1/settings/public') return Response.json({ data: { site_name: 'Test Site' } })
      if (url.pathname === '/api/v1/account/overview') return Response.json(overview.body)
      if (url.pathname === '/api/v1/packages') return Response.json(listOf([makePackage()]))
      if (url.pathname === '/api/v1/faqs') return Response.json({ data: [] })
      return Response.json({ message: 'Not found', code: 'not_found' }, { status: 404 })
    })
    const { router } = renderApp('/')
    await waitFor(() => expect(document.querySelector('.guard-skel')).not.toBeNull())
    await new Promise((r) => setTimeout(r, 30))
    expect(document.querySelector('.guard-skel')).toHaveAttribute('role', 'status')
    expect(screen.getAllByText('Loading...').length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.queryByRole('heading', { name: '4 steps to master IELTS with us' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Welcome back, Ann' })).toBeNull()
    expect(router.state.location.pathname).toBe('/')
    release()
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome back, Ann' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard')
  })

  it('shows the overview when the session check fails (state unknown, no redirect)', async () => {
    mockServer({
      ...publicApi,
      [SESSION]: { status: 503, body: { message: 'Down.', code: 'server_error' } },
    })
    const { router } = renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Test Site' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '4 steps to master IELTS with us' })).toBeInTheDocument()
    expect(document.querySelector('.guard-skel')).toBeNull()
    expect(router.state.location.pathname).toBe('/')
  })

  it('keeps About and Packages reachable for a signed-in user', async () => {
    mockServer({ ...publicApi, [SESSION]: { body: { data: makeUser() } } })
    const about = renderApp('/about')
    expect(await screen.findByRole('button', { name: 'Ann, account menu' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: /^About/ })).toBeInTheDocument()
    expect(about.router.state.location.pathname).toBe('/about')
    about.unmount()

    mockServer({ ...publicApi, [SESSION]: { body: { data: makeUser({ role: 'ADMIN' }) } } })
    const packages = renderApp('/packages')
    expect(await screen.findByRole('button', { name: 'Ann, account menu' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'API Pack' })).toHaveAttribute('href', '/packages/api-pack')
    expect(packages.router.state.location.pathname).toBe('/packages')
  })
})
