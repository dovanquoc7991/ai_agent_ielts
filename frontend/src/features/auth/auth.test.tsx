import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RequireAdmin, RequireAuth, RequireVerified } from '../../router/auth'
import { emptyList, makeUser, mockServer, renderRoutes, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { enT } from '../../i18n/translate'
import { createResetSchema } from './schemas'
import { resetThrottlesForTests } from './throttle'

const unauthenticated = { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } }

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AuthProvider states', () => {
  it('shows a placeholder while /me loads, then the guest header', async () => {
    mockServer({ 'GET /api/v1/me': unauthenticated })
    renderApp('/about')
    expect(await screen.findByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/about?auth=login')
    expect(screen.getByRole('link', { name: 'Sign Up' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Account menu/ })).toBeNull()
  })

  it('treats a failing /me (server down) as guest without blocking public pages', async () => {
    mockServer({ 'GET /api/v1/me': { status: 500, body: { message: 'x', code: 'server_error' } } })
    renderApp('/about')
    expect(await screen.findByRole('link', { name: 'Sign In' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: /^About/ })).toBeInTheDocument()
  })

  it('loads the signed-in user and shows the user menu with a logout item', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/me/sessions': { body: { data: [] } },
    })
    const { router } = renderApp('/about')
    const trigger = await screen.findByRole('button', { name: 'Ann, account menu' })
    expect(screen.queryByRole('link', { name: 'Sign In' })).toBeNull()
    await userEvent.click(trigger)
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByText('ann@example.test')).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard')
    // Orders is no longer in the account menu (the orders pages stay reachable from checkout and the dashboard).
    expect(within(menu).queryByRole('menuitem', { name: 'Orders' })).toBeNull()
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Dashboard', 'Profile', 'Log out'])
    expect(within(menu).getByRole('menuitem', { name: 'Profile' })).not.toHaveAttribute('href')
    expect(within(menu).getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Admin' })).toBeNull()
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Profile' }))
    expect(await screen.findByRole('dialog', { name: 'Your profile' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/about')
  })

  it('can open the profile dialog after navigating while the account menu is closed', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/me/sessions': { body: { data: [] } },
    })
    const { router } = renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    await userEvent.click(screen.getAllByRole('link', { name: 'Contact' })[0])
    await screen.findByRole('heading', { level: 1, name: 'Contact us' })
    await userEvent.click(await screen.findByRole('button', { name: 'Ann, account menu' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Profile' }))

    expect(await screen.findByRole('dialog', { name: 'Your profile' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/contact')
  })
})

describe('mobile menu', () => {
  afterEach(() => resetViewport())

  it('shows the guest buttons, or the user block with Log out when signed in', async () => {
    setViewport(375)
    mockServer({ 'GET /api/v1/me': unauthenticated })
    const guest = renderApp('/about')
    await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }))
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    expect(within(menu).getByRole('link', { name: 'Sign In' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Sign Up' })).toBeInTheDocument()
    guest.unmount()

    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'POST /api/v1/auth/logout': { status: 204 },
    })
    renderApp('/about')
    await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }))
    const signedIn = screen.getByRole('dialog', { name: 'Menu' })
    expect(await within(signedIn).findByText('ann@example.test')).toBeInTheDocument()
    expect(within(signedIn).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard')
    expect(within(signedIn).queryByRole('link', { name: 'Sign In' })).toBeNull()
    await userEvent.click(within(signedIn).getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('You have been logged out.')).toBeInTheDocument()
  })
})

describe('logout', () => {
  it('posts logout, clears the whole query cache, goes home and returns to guest', async () => {
    const server = mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'POST /api/v1/auth/logout': { status: 204 },
    })
    const app = renderApp('/about')
    app.queryClient.setQueryData(['account', 'overview'], { secret: 'previous user data' })
    await userEvent.click(await screen.findByRole('button', { name: 'Ann, account menu' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Log out' }))

    await waitFor(() => expect(server.count('POST', '/api/v1/auth/logout')).toBe(1))
    await waitFor(() => expect(app.queryClient.getQueryData(['account', 'overview'])).toBeUndefined())
    expect(await screen.findByRole('link', { name: 'Sign In' })).toBeInTheDocument()
    await waitFor(() => expect(app.router.state.location.pathname).toBe('/'))
    expect(await screen.findByText('You have been logged out.')).toBeInTheDocument()
  })

  it('treats a 401 on logout as already logged out', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'POST /api/v1/auth/logout': unauthenticated,
    })
    renderApp('/about')
    await userEvent.click(await screen.findByRole('button', { name: 'Ann, account menu' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Log out' }))
    expect(await screen.findByRole('link', { name: 'Sign In' })).toBeInTheDocument()
  })

  it('stays signed in and shows an error toast when logout fails with a server error', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'POST /api/v1/auth/logout': { status: 500, body: { message: 'x', code: 'server_error' } },
    })
    renderApp('/about')
    await userEvent.click(await screen.findByRole('button', { name: 'Ann, account menu' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Log out' }))
    expect(await screen.findByText('Could not log out. Please try again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ann, account menu' })).toBeInTheDocument()
  })
})

describe('route guards', () => {
  it('sends a guest from /dashboard to the sign-in dialog over the home page with next and a notice', async () => {
    mockServer({ 'GET /api/v1/me': unauthenticated })
    const { router } = renderApp('/dashboard/orders?page=2')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    expect(router.state.location.pathname).toBe('/')
    expect(router.state.location.search).toBe('?auth=login&next=%2Fdashboard%2Forders%3Fpage%3D2')
    expect(within(dialog).getByText('Sign in to continue.')).toBeInTheDocument()
  })

  it('does not flash the login page while the session check is loading', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (url.pathname === '/api/v1/auth/session') await gate
      return Response.json({ data: null })
    })
    const { router } = renderApp('/dashboard')
    await new Promise((r) => setTimeout(r, 30))
    expect(router.state.location.pathname).toBe('/dashboard')
    expect(screen.queryByRole('dialog', { name: 'Sign In' })).toBeNull()
    release()
    expect(await screen.findByRole('dialog', { name: 'Sign In' })).toBeInTheDocument()
  })

  it('lets a signed-in customer into the dashboard', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/account/overview': {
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
      },
    })
    renderApp('/dashboard')
    expect(await screen.findByRole('heading', { level: 1, name: 'Hi Ann' })).toBeInTheDocument()
  })

  const adminRoutes = [
    {
      path: 'admin',
      element: <RequireAdmin />,
      children: [{ index: true, element: <h1>Admin home</h1> }],
    },
    // Guests are sent to the sign-in dialog over the home page (`/?auth=login`).
    { index: true, element: <h1>Home page</h1> },
  ]

  it('shows the 403 page to a customer on admin routes', async () => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser({ role: 'CUSTOMER' }) } } })
    renderRoutes(adminRoutes, '/admin')
    expect(await screen.findByRole('heading', { level: 1, name: "You don't have access to this page" })).toBeInTheDocument()
    expect(screen.queryByText('Admin home')).toBeNull()
  })

  it('redirects a guest on admin routes to login', async () => {
    mockServer({ 'GET /api/v1/me': unauthenticated })
    const { router } = renderRoutes(adminRoutes, '/admin')
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?auth=login&next=%2Fadmin')
  })

  it('lets an admin through', async () => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } })
    renderRoutes(adminRoutes, '/admin')
    expect(await screen.findByText('Admin home')).toBeInTheDocument()
  })

  const verifiedRoutes = [
    { path: 'checkout', element: <RequireVerified />, children: [{ index: true, element: <h1>Checkout</h1> }] },
    { path: 'verify-email', element: <h1>Verify page</h1> },
    { path: 'login', element: <h1>Login page</h1> },
  ]

  it('RequireVerified sends unverified users to /verify-email when the setting is on', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser({ email_verified: false, email_verified_at: null }) } },
      'GET /api/v1/settings/public': { body: { data: { email_verification_required_for_checkout: true } } },
    })
    const { router } = renderRoutes(verifiedRoutes, '/checkout')
    expect(await screen.findByText('Verify page')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?next=%2Fcheckout')
  })

  it('RequireVerified passes through when the setting is off, or the user is verified', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser({ email_verified: false, email_verified_at: null }) } },
      'GET /api/v1/settings/public': { body: { data: { email_verification_required_for_checkout: false } } },
    })
    renderRoutes(verifiedRoutes, '/checkout')
    expect(await screen.findByText('Checkout')).toBeInTheDocument()
  })

  it('RequireAuth is usable standalone', async () => {
    mockServer({ 'GET /api/v1/me': unauthenticated })
    renderRoutes(
      [
        { path: 'private', element: <RequireAuth />, children: [{ index: true, element: <h1>Private</h1> }] },
        { index: true, element: <h1>Home page</h1> },
      ],
      '/private',
    )
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(await screen.findByRole('dialog', { name: 'Sign In' })).toBeInTheDocument()
  })
})

describe('login redirects', () => {
  it('sends a signed-in visitor of /login straight to a validated next', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/account/orders': { body: emptyList() },
    })
    const { router } = renderApp('/login?next=%2Fdashboard%2Forders')
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/orders'))
    expect(screen.queryByRole('dialog', { name: 'Sign In' })).toBeNull()
  })

  it('sends a signed-in visitor of /?auth=login (an old link) to a validated next without opening the dialog', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/account/orders': { body: emptyList() },
    })
    const { router } = renderApp('/?auth=login&next=%2Fdashboard%2Forders')
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/orders'))
    expect(router.state.location.search).toBe('')
    expect(screen.queryByRole('dialog', { name: 'Sign In' })).toBeNull()
  })

  it('ignores an unsafe next and lands on the default page', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/account/overview': { status: 500, body: { message: 'x', code: 'server_error' } },
    })
    const { router } = renderApp('/login?next=%2F%2Fevil.com')
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
  })
})

describe('session expiry', () => {
  it('opens a non-dismissible alertdialog when a 401 arrives on a protected page', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/account/overview': unauthenticated,
      'GET /api/v1/me/plan': unauthenticated,
    })
    const { router } = renderApp('/dashboard')
    const dialog = await screen.findByRole('alertdialog', { name: 'Your session expired' })
    expect(within(dialog).getByRole('button', { name: 'Sign In' })).toBeInTheDocument()
    // Esc must not dismiss it.
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fdashboard'))
    expect(router.state.location.pathname).toBe('/')
    const signIn = await screen.findByRole('dialog', { name: 'Sign In' })
    expect(within(signIn).getByText('Your session expired. Sign in again to continue.')).toBeInTheDocument()
  })

  it('silently becomes guest on public pages (no dialog)', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/packages/api-pack': unauthenticated,
    })
    const { router } = renderApp('/about')
    await screen.findByRole('button', { name: 'Ann, account menu' })
    await router.navigate('/packages/api-pack')
    expect(await screen.findByRole('link', { name: 'Sign In' })).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})

describe('new password rules (F10)', () => {
  const check = (password: string) => {
    const r = createResetSchema(enT).safeParse({ password, password_confirmation: password })
    return r.success ? [] : r.error.issues.filter((i) => i.path[0] === 'password').map((i) => i.message)
  }

  it('rejects a 40-character password that is 114 UTF-8 bytes (server limit is 72 bytes)', () => {
    const pw = 'Aa1' + 'ệ'.repeat(37)
    expect(pw).toHaveLength(40)
    expect(new TextEncoder().encode(pw).length).toBe(114)
    expect(check(pw)).toContain('Use 72 bytes or fewer (accented characters count as more than one).')
  })

  it('counts bytes at the boundary: 72 ASCII bytes pass, 73 fail', () => {
    expect(check('Aa1' + 'x'.repeat(69))).toEqual([])
    expect(check('Aa1' + 'x'.repeat(70)).length).toBeGreaterThan(0)
  })

  it('accepts accented letters for the lowercase and uppercase rules', () => {
    expect(check('ĐƯỜNGđườ1234')).toEqual([])
    // Only accented letters in both cases.
    expect(check('ĐƯỜđườ12345')).toEqual([])
    expect(check('ĐƯỜ12345678')).toContain('Include a lowercase letter.')
    expect(check('đườ12345678')).toContain('Include an uppercase letter.')
  })
})
