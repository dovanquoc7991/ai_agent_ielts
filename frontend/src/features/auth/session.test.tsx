import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSession, queryKeys } from '../../api'
import { makeUser, mockServer, renderRoutes, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { RequireAuth } from '../../router/auth'
import { CONTACT_DRAFT_KEY } from '../contact/schema'
import { useAuth } from './authContext'
import { isProtectedPath } from './SessionExpiredDialog'
import { resetThrottlesForTests } from './throttle'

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
const unauthenticated = { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } }
const tooMany = {
  status: 429,
  headers: { 'Retry-After': '30' },
  body: { message: 'Too many requests.', code: 'rate_limited' },
}
const serverDown = { status: 503, body: { message: 'Down.', code: 'server_error' } }
const SESSION = 'GET /api/v1/auth/session'

/** Dashboard shell: the signed-in user panel at the foot of the sidebar (no top header). */
const userPanel = async () => {
  await screen.findByRole('button', { name: 'Account actions' })
  return document.querySelector<HTMLElement>('.dash__sidebar .sidebar-user')!
}

/** Log out from the dashboard: open the drawer (jsdom has no matchMedia, so the shell is in drawer mode), then the kebab menu. */
async function logOutFromDashboard() {
  await userEvent.click(await screen.findByRole('button', { name: 'Open navigation' }))
  const drawer = await screen.findByRole('dialog', { name: 'Dashboard navigation' })
  await userEvent.click(within(drawer).getByRole('button', { name: 'Account actions' }))
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Log out' }))
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('getSession', () => {
  it('calls the isolated session endpoint', async () => {
    const server = mockServer({ [SESSION]: { body: { data: null } } })
    await expect(getSession()).resolves.toEqual({ data: null })
    expect(server.calls.map((c) => c.path)).toEqual(['/api/v1/auth/session'])
  })
})

describe('startup session check', () => {
  it('200 {data:null}: guest, and /me is never called (no 401 for visitors)', async () => {
    const server = mockServer({ [SESSION]: { body: { data: null } } })
    renderApp('/about')
    expect(await screen.findByRole('link', { name: 'Sign In' })).toBeInTheDocument()
    expect(screen.queryByText(/could not check/i)).toBeNull()
    expect(server.count('GET', '/api/v1/me')).toBe(0)
  })

  it('200 {data:user}: authenticated, and /me is not needed', async () => {
    const server = mockServer({ [SESSION]: { body: { data: makeUser() } } })
    renderApp('/about')
    expect(await screen.findByRole('button', { name: 'Ann, account menu' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign In' })).toBeNull()
    expect(server.count('GET', '/api/v1/me')).toBe(0)
  })

  it('an explicit 401 means guest', async () => {
    mockServer({ [SESSION]: unauthenticated })
    renderApp('/about')
    expect(await screen.findByRole('link', { name: 'Sign In' })).toBeInTheDocument()
    expect(screen.queryByText(/could not check/i)).toBeNull()
  })

  it.each([
    ['429', tooMany, /too many requests/i],
    ['5xx', serverDown, /server may be busy or unreachable/i],
  ])('%s: does not decide guest, does not redirect, offers a retry and recovers', async (_n, failure, text) => {
    let fail = true
    mockServer({
      [SESSION]: () => (fail ? failure : { body: { data: makeUser() } }),
      'GET /api/v1/account/overview': overview,
    })
    const { router } = renderApp('/dashboard')

    // Protected page: an error state with retry instead of /login.
    expect(await screen.findByRole('heading', { name: "We couldn't check your session" })).toBeInTheDocument()
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard')
    expect(router.state.location.search).toBe('')
    expect(screen.queryByRole('heading', { name: 'Sign In' })).toBeNull()

    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Hi Ann' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard')
  })

  it('network error: public pages stay usable with a non-blocking banner (not redirected), retry recovers', async () => {
    let offline = true
    const server = mockServer({ [SESSION]: { body: { data: makeUser() } } })
    const online = server.fn.getMockImplementation()!
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        if (offline) throw new TypeError('Failed to fetch')
        return online(input, init)
      }),
    )
    const { router } = renderApp('/about')
    expect(await screen.findByRole('heading', { level: 1, name: /^About/ })).toBeInTheDocument()
    const banner = await screen.findByText(/could not check whether you are signed in/i)
    expect(banner.closest('[role="status"]')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/about')

    offline = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Ann, account menu' })).toBeInTheDocument()
    expect(screen.queryByText(/could not check whether you are signed in/i)).toBeNull()
  })

  it('a failed check on /login still shows the sign-in dialog instead of hanging', async () => {
    mockServer({ [SESSION]: tooMany })
    renderApp('/login')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    expect(await within(dialog).findByLabelText('Email')).toBeInTheDocument()
  })

  it('a standalone guard on a failed check shows the retry state and never redirects', async () => {
    mockServer({ [SESSION]: tooMany })
    const { router } = renderRoutes(
      [
        { path: 'private', element: <RequireAuth />, children: [{ index: true, element: <h1>Private</h1> }] },
        { path: 'login', element: <h1>Login page</h1> },
      ],
      '/private',
    )
    expect(await screen.findByRole('heading', { name: "We couldn't check your session" })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/private')
    expect(screen.queryByText('Login page')).toBeNull()
  })
})

describe('429 and 5xx on other requests never change the auth state', () => {
  it.each([
    ['429', tooMany],
    ['500', { status: 500, body: { message: 'x', code: 'server_error' } }],
    ['503', serverDown],
  ])('a %s from a dashboard query keeps the user signed in (no dialog, no redirect)', async (_n, reply) => {
    mockServer({ [SESSION]: { body: { data: makeUser() } }, 'GET /api/v1/account/overview': reply })
    const { router } = renderApp('/dashboard')
    expect(within(await userPanel()).getByText('Ann Lee')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(router.state.location.pathname).toBe('/dashboard')
    expect(within(await userPanel()).getByText('Ann Lee')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account actions' })).toBeInTheDocument()
  })

  it('refresh() through /me keeps the current user on 429 but ends the session on 401', async () => {
    let me: 'limited' | 'gone' = 'limited'
    mockServer({
      [SESSION]: { body: { data: makeUser() } },
      'GET /api/v1/me': () => (me === 'limited' ? tooMany : unauthenticated),
    })
    let result: unknown = 'unset'
    function Probe() {
      const { status, user, refresh } = useAuth()
      return (
        <>
          <p>{`${status}:${user?.name ?? 'none'}`}</p>
          <button type="button" onClick={() => void refresh().then((u) => (result = u?.name ?? null))}>
            refresh
          </button>
        </>
      )
    }
    renderRoutes([{ path: 'probe', element: <Probe /> }], '/probe')
    expect(await screen.findByText('authenticated:Ann Lee')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'refresh' }))
    await waitFor(() => expect(result).toBe('Ann Lee'))
    expect(screen.getByText('authenticated:Ann Lee')).toBeInTheDocument()

    me = 'gone'
    await userEvent.click(screen.getByRole('button', { name: 'refresh' }))
    expect(await screen.findByText('guest:none')).toBeInTheDocument()
    expect(result).toBeNull()
  })
})

describe('logout destination and expiry redirect', () => {
  const signedIn = () =>
    mockServer({
      [SESSION]: { body: { data: makeUser() } },
      'GET /api/v1/account/overview': overview,
      'POST /api/v1/auth/logout': { status: 204 },
    })

  it('logging out from inside /dashboard lands on the home page, not /login?next=', async () => {
    signedIn()
    const { router } = renderApp('/dashboard')
    await logOutFromDashboard()
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(router.state.location.search).toBe('')
    expect(await screen.findByText('You have been logged out.')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Sign In' })).toBeInTheDocument()
    // Settled: no late redirect to the login page.
    await new Promise((r) => setTimeout(r, 50))
    expect(router.state.location.pathname).toBe('/')
  })

  it('after logging out, a later visit to /dashboard opens the sign-in dialog with next again', async () => {
    signedIn()
    const { router } = renderApp('/dashboard')
    await logOutFromDashboard()
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    await router.navigate('/dashboard/orders')
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fdashboard%2Forders'))
    expect(router.state.location.pathname).toBe('/')
  })

  it('session expiry (401 on an authenticated request) still goes to sign-in with next', async () => {
    mockServer({ [SESSION]: { body: { data: makeUser() } }, 'GET /api/v1/account/overview': unauthenticated, 'GET /api/v1/me/plan': unauthenticated })
    const { router } = renderApp('/dashboard')
    const dialog = await screen.findByRole('alertdialog', { name: 'Your session expired' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fdashboard'))
    expect(router.state.location.pathname).toBe('/')
  })
})

describe('account menu trigger name (WCAG 2.5.3 Label in Name)', () => {
  it.each([
    ['Ann Lee', 'Ann'],
    ['Ann Marie Lee', 'Ann'],
  ])('has no aria-label and its name starts with the visible text (%s)', async (name, first) => {
    mockServer({ [SESSION]: { body: { data: makeUser({ name }) } } })
    renderApp('/about')
    const trigger = await screen.findByRole('button', { name: `${first}, account menu` })
    expect(trigger).not.toHaveAttribute('aria-label')
    expect(trigger).not.toHaveAttribute('aria-labelledby')
    const visible = trigger.querySelector('.usermenu__name')
    expect(visible).toHaveTextContent(first)
    expect(`${first}, account menu`.startsWith(visible?.textContent ?? '#')).toBe(true)
  })

  it('keeps the avatar initials out of the accessible name', async () => {
    mockServer({ [SESSION]: { body: { data: makeUser() } } })
    renderApp('/about')
    const trigger = await screen.findByRole('button', { name: 'Ann, account menu' })
    expect(trigger.querySelector('.avatar')).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('isProtectedPath (F9)', () => {
  it('covers the RequireAuth commerce routes', () => {
    expect(isProtectedPath('/checkout')).toBe(true)
    expect(isProtectedPath('/orders/abc/confirmation')).toBe(true)
    expect(isProtectedPath('/dashboard')).toBe(true)
    expect(isProtectedPath('/cart')).toBe(false)
    expect(isProtectedPath('/checkout-help')).toBe(false)
  })
})

describe('account cache and session expiry (F3)', () => {
  it('login clears the previous cart query (["cart","server"]) along with account data', async () => {
    mockServer({
      [SESSION]: { body: { data: null } },
      'POST /api/v1/auth/login': { body: { data: makeUser() } },
      'GET /api/v1/cart': { body: { data: { items: [] } } },
    })
    const sentinel = { items: [], marker: 'previous-user-cart' }
    let afterLogin: unknown = 'unset'
    let qc: ReturnType<typeof renderRoutes>['queryClient'] | null = null
    function Probe() {
      const { status, login } = useAuth()
      return (
        <>
          <p>{status}</p>
          <button
            type="button"
            onClick={() =>
              void login({ email: 'ann@example.test', password: 'secret-pass-1' }).then(() => {
                afterLogin = qc?.getQueryData(queryKeys.cart.server)
              })
            }
          >
            login
          </button>
        </>
      )
    }
    const utils = renderRoutes([{ path: 'probe', element: <Probe /> }], '/probe')
    qc = utils.queryClient
    expect(await screen.findByText('guest')).toBeInTheDocument()
    qc.setQueryData(queryKeys.cart.server, sentinel)
    qc.setQueryData(['account', 'overview'], { marker: 'previous-user' })
    await userEvent.click(screen.getByRole('button', { name: 'login' }))
    await waitFor(() => expect(afterLogin).not.toBe('unset'))
    expect(afterLogin).not.toBe(sentinel)
    expect(afterLogin).toBeUndefined()
    expect(qc.getQueryData(['account', 'overview'])).toBeUndefined()
  })

  it('a 401 from refresh() clears the query cache and shows the session-expired dialog', async () => {
    mockServer({ [SESSION]: { body: { data: makeUser() } }, 'GET /api/v1/me': unauthenticated })
    function Probe() {
      const { status, refresh } = useAuth()
      return (
        <>
          <p>{status}</p>
          <button type="button" onClick={() => void refresh()}>
            refresh
          </button>
        </>
      )
    }
    const { queryClient } = renderRoutes([{ path: 'dashboard', element: <Probe /> }], '/dashboard')
    expect(await screen.findByText('authenticated')).toBeInTheDocument()
    queryClient.setQueryData(['packages', 'list', {}], { marker: 'cached' })
    queryClient.setQueryData(['account', 'overview'], { marker: 'cached' })
    await userEvent.click(screen.getByRole('button', { name: 'refresh' }))
    expect(await screen.findByRole('alertdialog', { name: 'Your session expired' })).toBeInTheDocument()
    expect(screen.getByText('guest')).toBeInTheDocument()
    expect(queryClient.getQueryData(['packages', 'list', {}])).toBeUndefined()
    expect(queryClient.getQueryData(['account', 'overview'])).toBeUndefined()
  })
})

describe('per-user browser storage is cleared on logout and on session expiry', () => {
  const seed = () => {
    window.localStorage.setItem('notifications.desktop.v1.1', 'off')
    window.localStorage.setItem('notifications.notified.v1.1', '["k1"]')
    window.localStorage.setItem('notifications.shown.v1.1', '["k1"]')
    window.localStorage.setItem('quota-banner-dismissed.1', '1')
    window.localStorage.setItem('quota-banner-dismissed', '1')
    window.localStorage.setItem('unrelated', 'keep')
  }
  const expectCleared = () => {
    for (const key of ['notifications.desktop.v1.1', 'notifications.notified.v1.1', 'notifications.shown.v1.1', 'quota-banner-dismissed.1', 'quota-banner-dismissed'])
      expect(window.localStorage.getItem(key)).toBeNull()
    expect(window.localStorage.getItem('unrelated')).toBe('keep')
  }
  afterEach(() => window.localStorage.clear())

  it('logout', async () => {
    mockServer({ [SESSION]: { body: { data: makeUser() } }, 'POST /api/v1/auth/logout': { status: 204 } })
    seed()
    renderApp('/about')
    await userEvent.click(await screen.findByRole('button', { name: 'Ann, account menu' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Log out' }))
    expect(await screen.findByText('You have been logged out.')).toBeInTheDocument()
    expectCleared()
  })

  it('session expiry (401)', async () => {
    mockServer({ [SESSION]: { body: { data: makeUser() } }, 'GET /api/v1/account/overview': unauthenticated, 'GET /api/v1/me/plan': unauthenticated })
    seed()
    renderApp('/dashboard')
    expect(await screen.findByRole('alertdialog', { name: 'Your session expired' })).toBeInTheDocument()
    expectCleared()
  })
})

describe('logout clears per-session drafts (S2)', () => {
  it('removes the contact draft and the checkout idempotency key from sessionStorage', async () => {
    mockServer({ [SESSION]: { body: { data: makeUser() } }, 'POST /api/v1/auth/logout': { status: 204 } })
    window.sessionStorage.setItem(CONTACT_DRAFT_KEY, JSON.stringify({ name: 'Ann', message: 'private draft' }))
    window.sessionStorage.setItem('checkout-key', JSON.stringify({ fingerprint: '12:2||manual', key: 'k-123456789' }))
    window.sessionStorage.setItem('unrelated', 'keep')
    renderApp('/about')
    await userEvent.click(await screen.findByRole('button', { name: 'Ann, account menu' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Log out' }))
    expect(await screen.findByText('You have been logged out.')).toBeInTheDocument()
    expect(window.sessionStorage.getItem(CONTACT_DRAFT_KEY)).toBeNull()
    expect(window.sessionStorage.getItem('checkout-key')).toBeNull()
    expect(window.sessionStorage.getItem('unrelated')).toBe('keep')
  })

  it('session expiry (401) also removes the contact draft and the checkout idempotency key', async () => {
    mockServer({ [SESSION]: { body: { data: makeUser() } }, 'GET /api/v1/account/overview': unauthenticated, 'GET /api/v1/me/plan': unauthenticated })
    window.sessionStorage.setItem(CONTACT_DRAFT_KEY, JSON.stringify({ name: 'Ann', message: 'private draft' }))
    window.sessionStorage.setItem('checkout-key', JSON.stringify({ fingerprint: '12:2||manual', key: 'k-123456789' }))
    window.sessionStorage.setItem('unrelated', 'keep')
    renderApp('/dashboard')
    expect(await screen.findByRole('alertdialog', { name: 'Your session expired' })).toBeInTheDocument()
    expect(window.sessionStorage.getItem(CONTACT_DRAFT_KEY)).toBeNull()
    expect(window.sessionStorage.getItem('checkout-key')).toBeNull()
    expect(window.sessionStorage.getItem('unrelated')).toBe('keep')
  })
})
