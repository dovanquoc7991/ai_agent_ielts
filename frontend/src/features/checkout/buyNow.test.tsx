import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { cartItem, makeCart, manualMethod, money } from '../../test/commerceHelpers'
import { listOf, makePackage, polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'

/**
 * QA coverage for single-package Buy now (cart removal): the guest round trip through login,
 * the cart replace under React.StrictMode, the failure states, and a no-cart-UI sweep.
 */

const unauthenticated = { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } }
const pkgReply = (over: Record<string, unknown> = {}) => ({ body: { data: makePackage(over), related: [] } })
const oldLine = cartItem({
  id: 40,
  quantity: 3,
  package: { ...cartItem().package, id: 9, slug: 'old-pack', name: 'Old Pack' },
})

/** A server cart with state: it starts with an unrelated package; DELETE empties it, POST adds one unit. */
function cartServer(extra: Record<string, ServerReply> = {}, opts: { signedIn?: boolean } = {}) {
  let signedIn = opts.signedIn ?? true
  let items: unknown[] = [oldLine]
  const cart = () =>
    makeCart({ items, subtotal: money(items.length ? 5900 : 0), total: money(items.length ? 5900 : 0) })
  const server = mockServer({
    'GET /api/v1/me': () => (signedIn ? { body: { data: makeUser() } } : unauthenticated),
    'POST /api/v1/auth/login': () => {
      signedIn = true
      return { body: { data: makeUser() } }
    },
    'GET /api/v1/packages/api-pack': pkgReply({ max_quantity_per_order: 1 }),
    'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    'GET /api/v1/cart': () => ({ body: { data: cart() } }),
    'DELETE /api/v1/cart': () => {
      items = []
      return { body: { data: cart() } }
    },
    'POST /api/v1/cart/items': (_url, init) => {
      const { package_id } = JSON.parse(String(init?.body)) as { package_id: number }
      items = [cartItem({ id: 50, quantity: 1, max_quantity: 1, line_total: money(5900), package: { ...cartItem().package, id: package_id } })]
      return { body: { data: cart() } }
    },
    ...extra,
  })
  const cartCalls = () =>
    server.calls.filter((c) => c.path.startsWith('/api/v1/cart')).map((c) => `${c.method} ${c.path}`)
  return { ...server, cartCalls }
}

const placeOrder = () => screen.findByRole('button', { name: /^Place order/ })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Buy now as a guest: log in, then checkout for exactly that package', () => {
  it('login keeps next=/checkout?package=<slug>; after login the cart is replaced and only that package is shown', async () => {
    const user = userEvent.setup()
    const server = cartServer({}, { signedIn: false })
    const { router } = renderApp('/packages/api-pack')
    const aside = await screen.findByRole('complementary', { name: 'Price and purchase' })
    await user.click(within(aside).getByRole('button', { name: 'Buy now' }))

    // The sign-in dialog opens over the package page.
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fcheckout%3Fpackage%3Dapi-pack'))
    expect(router.state.location.pathname).toBe('/packages/api-pack')
    expect(server.cartCalls()).toEqual([])

    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    await user.type(within(dialog).getByLabelText('Email'), 'ann@example.test')
    await user.type(within(dialog).getByLabelText('Password'), 'Secret-pass-1')
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/checkout'))
    expect(await placeOrder()).toHaveAccessibleName('Place order - $59.00')
    expect(router.state.location.search).toBe('')
    // The cart the user had before (Old Pack) is replaced, not merged.
    expect(server.cartCalls()).toEqual(['DELETE /api/v1/cart', 'POST /api/v1/cart/items'])
    expect(server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/cart/items')?.body).toEqual({
      package_id: 1,
      quantity: 1,
    })
    expect(screen.getAllByText('API Pack').length).toBeGreaterThan(0)
    expect(screen.queryByText('Old Pack')).toBeNull()
    expect(screen.queryByRole('group', { name: /Quantity for/ })).toBeNull()
    expect(server.count('POST', '/api/v1/cart/merge')).toBe(0)
    expect(window.localStorage.getItem('cart.v1')).toBeNull()
  })
})

describe('Buy now signed in, under React.StrictMode', () => {
  it('replaces the cart exactly once (one DELETE, then one POST) and drops the ?package param', async () => {
    const server = cartServer()
    const { router } = renderApp('/checkout?package=api-pack', { strict: true })
    expect(await placeOrder()).toHaveAccessibleName('Place order - $59.00')
    expect(router.state.location.pathname).toBe('/checkout')
    expect(router.state.location.search).toBe('')
    // Let any stray double-effect request land before counting.
    await new Promise((r) => setTimeout(r, 50))
    expect(server.cartCalls()).toEqual(['DELETE /api/v1/cart', 'POST /api/v1/cart/items'])
    expect(server.count('GET', '/api/v1/packages/api-pack')).toBe(1)
    expect(screen.queryByText('Old Pack')).toBeNull()
  })

  it('a reload of /checkout (no param) shows the server cart as is, without replacing it', async () => {
    const server = cartServer()
    renderApp('/checkout', { strict: true })
    expect(await screen.findByText('Old Pack')).toBeInTheDocument()
    expect(server.count('DELETE', '/api/v1/cart')).toBe(0)
    expect(server.count('POST', '/api/v1/cart/items')).toBe(0)
  })

  it('empty cart (StrictMode): "Nothing to check out yet" with a Browse packages link and no Place order', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/cart': { body: { data: makeCart({ items: [] }) } },
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/checkout', { strict: true })
    expect(await screen.findByText('Nothing to check out yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse packages' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByText('Your cart is empty')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Place order/ })).toBeNull()
  })
})

describe('Buy now failure states: alert with a Browse packages link', () => {
  const expectFailure = async (text: RegExp) => {
    // The toast region is also role="alert": pick the one that carries the message.
    const alert = (await screen.findByText(text)).closest<HTMLElement>('[role="alert"]')!
    expect(alert).not.toBeNull()
    expect(within(alert).getByRole('link', { name: 'Browse packages' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('button', { name: /^Place order/ })).toBeNull()
  }

  it('404 package: no cart change, error shown (StrictMode: the package is looked up once)', async () => {
    const server = cartServer({ 'GET /api/v1/packages/gone': { status: 404, body: { message: 'Not found', code: 'not_found' } } })
    renderApp('/checkout?package=gone', { strict: true })
    await expectFailure(/This package is no longer available\./)
    expect(server.cartCalls()).toEqual([])
    expect(server.count('GET', '/api/v1/packages/gone')).toBe(1)
  })

  it('unavailable package (POST /cart/items 422 item_unavailable)', async () => {
    const server = cartServer({
      'POST /api/v1/cart/items': {
        status: 422,
        body: {
          message: 'The package is unavailable.',
          code: 'validation_failed',
          reason: 'item_unavailable',
          errors: { package_id: ['The package is unavailable.'] },
        },
      },
    })
    renderApp('/checkout?package=api-pack', { strict: true })
    await expectFailure(/This package is no longer available\./)
    expect(server.cartCalls()).toEqual(['DELETE /api/v1/cart', 'POST /api/v1/cart/items'])
  })

  it('429 on the add: try-again text', async () => {
    cartServer({
      'POST /api/v1/cart/items': { status: 429, body: { message: 'x', code: 'rate_limited' }, headers: { 'Retry-After': '5' } },
    })
    renderApp('/checkout?package=api-pack', { strict: true })
    await expectFailure(/Too many requests\. Try again in a moment\./)
  })

  it('429 on the package lookup: try-again text and no cart change', async () => {
    const server = cartServer({
      'GET /api/v1/packages/api-pack': { status: 429, body: { message: 'x', code: 'rate_limited' }, headers: { 'Retry-After': '5' } },
    })
    renderApp('/checkout?package=api-pack')
    await expectFailure(/Too many requests\. Try again in a moment\./)
    expect(server.cartCalls()).toEqual([])
  })
})

describe('Buy now replace: navigation and partial failure', () => {
  const publicApi = {
    'GET /api/v1/packages': { body: listOf([]) },
    'GET /api/v1/faqs': { body: { data: [] } },
  }
  const serverError = { status: 500, body: { message: 'Server error', code: 'server_error' } }

  it('leaving while POST /cart/items is pending does not drag the user back to /checkout', async () => {
    const server = cartServer(publicApi)
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (init?.method?.toUpperCase() === 'POST' && url.pathname === '/api/v1/cart/items') await gate
      return server.fn(input, init)
    })
    const { router } = renderApp('/checkout?package=api-pack', { strict: true })
    await waitFor(() => expect(server.count('DELETE', '/api/v1/cart')).toBe(1))
    expect(server.count('POST', '/api/v1/cart/items')).toBe(0)
    await router.navigate('/packages')
    // The checkout page is gone (unmounted) before the add completes.
    await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: 'Checkout' })).toBeNull())
    release()
    await waitFor(() => expect(server.count('POST', '/api/v1/cart/items')).toBe(1))
    await new Promise((r) => setTimeout(r, 50))
    expect(router.state.location.pathname).toBe('/packages')
  })

  it('POST fails after the DELETE: reopening /checkout shows the empty cart, not the old lines', async () => {
    const server = cartServer({ 'POST /api/v1/cart/items': serverError })
    const { router } = renderApp('/checkout', { strict: true })
    // The old cart is cached (and fresh) from this first visit.
    expect(await screen.findByText('Old Pack')).toBeInTheDocument()
    await router.navigate('/checkout?package=api-pack')
    expect(await screen.findByText(/We couldn't start checkout for this package\./)).toBeInTheDocument()
    expect(server.cartCalls()).toContain('DELETE /api/v1/cart')
    await router.navigate('/checkout')
    expect(await screen.findByText('Nothing to check out yet')).toBeInTheDocument()
    expect(screen.queryByText('Old Pack')).toBeNull()
  })

  it('a failed replace (not "unavailable") offers Try again, which retries and continues to checkout', async () => {
    let fail = true
    const server = cartServer()
    const inner = server.fn
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (fail && init?.method?.toUpperCase() === 'POST' && url.pathname === '/api/v1/cart/items') {
        fail = false
        return Response.json(serverError.body, { status: 500 })
      }
      return inner(input, init)
    })
    const user = userEvent.setup()
    const { router } = renderApp('/checkout?package=api-pack', { strict: true })
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await placeOrder()).toHaveAccessibleName('Place order - $59.00')
    expect(router.state.location.search).toBe('')
    expect(server.cartCalls()).toEqual(['DELETE /api/v1/cart', 'DELETE /api/v1/cart', 'POST /api/v1/cart/items'])
  })

  it('an unavailable package offers no Try again', async () => {
    cartServer({ 'GET /api/v1/packages/gone': { status: 404, body: { message: 'Not found', code: 'not_found' } } })
    renderApp('/checkout?package=gone', { strict: true })
    await screen.findByText(/This package is no longer available\./)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('/cart is gone', () => {
  it('signed in: /cart replaces history with /packages and never calls the cart API', async () => {
    const server = mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/packages': { body: listOf([]) },
      'GET /api/v1/faqs': { body: { data: [] } },
    })
    const { router } = renderApp('/cart')
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'))
    expect(router.state.historyAction).toBe('REPLACE')
    expect(server.calls.some((c) => c.path.startsWith('/api/v1/cart'))).toBe(false)
  })
})

describe('no cart UI anywhere', () => {
  const pkgs = [makePackage(), makePackage({ id: 2, slug: 'second', name: 'Second Pack', is_featured: true })]
  const publicApi = {
    'GET /api/v1/packages': { body: listOf(pkgs) },
    'GET /api/v1/packages/api-pack': pkgReply(),
    'GET /api/v1/faqs': { body: { data: [] } },
  }

  const expectNoCartUi = () => {
    expect(screen.queryByRole('button', { name: /add to cart/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /cart/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /^cart/i })).toBeNull()
    expect(screen.queryByText(/view cart/i)).toBeNull()
    expect(document.querySelector('a[href="/cart"], a[href^="/cart?"]')).toBeNull()
  }

  it.each(['/', '/packages', '/packages/api-pack'])('guest on %s', async (path) => {
    mockServer({ 'GET /api/v1/me': unauthenticated, ...publicApi })
    renderApp(path)
    await screen.findByRole('link', { name: 'Sign In' })
    // The overview page has no package cards; the pricing page has no checkout while subscriptions are unavailable.
    if (path === '/') await screen.findByRole('heading', { name: '4 steps to master IELTS with us' })
    else if (path === '/packages') await screen.findByRole('heading', { name: 'Choose the plan that fits your IELTS journey' })
    else await screen.findAllByRole('button', { name: 'Buy now' })
    expectNoCartUi()
  })

  it.each(['/packages', '/packages/api-pack', '/checkout'])('signed in on %s', async (path) => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/cart': { body: { data: makeCart() } },
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
      ...publicApi,
    })
    renderApp(path)
    if (path === '/checkout') await placeOrder()
    else if (path === '/packages') await screen.findByRole('heading', { name: 'Choose the plan that fits your IELTS journey' })
    else await screen.findAllByRole('button', { name: 'Buy now' })
    expectNoCartUi()
  })
})
