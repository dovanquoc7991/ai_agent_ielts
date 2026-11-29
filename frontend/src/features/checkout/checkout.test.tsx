import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { cartBody, cartItem, makeCart, makeOrder, manualMethod, money, testMethod } from '../../test/commerceHelpers'
import { polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { mapCheckoutError } from './checkoutErrors'
import { clearIdempotencyKey, fingerprintOf, getIdempotencyKey } from './idempotency'

const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const fmt = (m: { amount: number }) => `$${(m.amount / 100).toFixed(2)}`
const order = makeOrder()

function base(extra: Record<string, ServerReply> = {}) {
  return mockServer({
    ...me,
    'GET /api/v1/cart': cartBody(),
    'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    [`GET /api/v1/account/orders/${order.id}`]: { body: { data: order } },
    ...extra,
  })
}

const submitButton = () => screen.findByRole('button', { name: /^Place order/ })

async function acceptTerms(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('checkbox', { name: /I agree to the Terms of Service and Refund policy/ }))
}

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

describe('checkout gates', () => {
  it('sends guests to /login?next=%2Fcheckout and keeps the cart', async () => {
    window.localStorage.setItem('cart.v1', JSON.stringify({ v: 1, items: [{ package_id: 1, slug: 'a', quantity: 1 }] }))
    mockServer({})
    const { router } = renderApp('/checkout')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?next=%2Fcheckout')
    expect(window.localStorage.getItem('cart.v1')).not.toBeNull()
  })

  it('shows the empty-cart state (h1 stays Checkout)', async () => {
    base({ 'GET /api/v1/cart': cartBody({ items: [] }) })
    renderApp('/checkout')
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Checkout' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Place order/ })).toBeNull()
  })

  it('unverified email: non-dismissible alert with resend, submit is aria-disabled and sends nothing', async () => {
    const user = userEvent.setup()
    const server = base({ 'GET /api/v1/me': { body: { data: makeUser({ email_verified: false, email_verified_at: null }) } } })
    renderApp('/checkout')
    const alert = await screen.findByText('Verify your email to place your order', { selector: 'p' })
    expect(alert).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
    const btn = await submitButton()
    expect(btn).toHaveAttribute('aria-disabled', 'true')
    await acceptTerms(user)
    await user.click(btn)
    expect(server.count('POST', '/api/v1/checkout')).toBe(0)
  })

  it('no payment methods: error alert and no submit', async () => {
    const user = userEvent.setup()
    const server = base({ 'GET /api/v1/payment-methods': { body: { data: [] } } })
    renderApp('/checkout')
    expect(await screen.findByText(/No payment method is available right now/)).toBeInTheDocument()
    await acceptTerms(user)
    await user.click(await submitButton())
    expect(server.count('POST', '/api/v1/checkout')).toBe(0)
  })

  it('renders only the methods the API returns, with a Test badge and notice for test methods', async () => {
    base({
      'GET /api/v1/payment-methods': {
        body: { data: [{ ...manualMethod, label: 'Wire from API' }, testMethod] },
      },
    })
    renderApp('/checkout')
    const group = await screen.findByRole('group', { name: 'Payment method' })
    expect(within(group).getByText('Wire from API')).toBeInTheDocument()
    expect(within(group).queryByText('Bank transfer')).toBeNull()
    const testRadio = within(group).getByRole('radio', { name: /Test payment/ })
    expect(within(group).getByText('Test')).toBeInTheDocument()
    // Preselects the first non-test method.
    expect(within(group).getByRole('radio', { name: /Wire from API/ })).toBeChecked()
    expect(screen.getAllByText('No real payment is taken in test mode.').length).toBeGreaterThan(0)
    await userEvent.click(testRadio)
    expect(screen.getByText(/Orders paid this way are for testing only/)).toBeInTheDocument()
  })

  it('free order (nothing to pay): no method picker and a plain Place order label', async () => {
    base({ 'GET /api/v1/cart': cartBody({ requires_payment: false, total: money(0), discount: money(11800) }) })
    renderApp('/checkout')
    expect(await screen.findByText('No payment is needed for this order.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Place order' })).toBeInTheDocument()
  })
})

describe('placing the order', () => {
  it('requires the terms checkbox and sends nothing without it', async () => {
    const user = userEvent.setup()
    const server = base()
    renderApp('/checkout')
    await user.click(await submitButton())
    expect(await screen.findByText('You must accept the terms to place your order.')).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/checkout')).toBe(0)
  })

  it('posts method, terms and expected_total only (no prices or items), with an Idempotency-Key, then opens the confirmation', async () => {
    const user = userEvent.setup()
    const server = base({ 'POST /api/v1/checkout': { status: 201, body: { data: order } } })
    const { router } = renderApp('/checkout')
    expect(await submitButton()).toHaveAccessibleName('Place order - $118.00')
    await acceptTerms(user)
    await user.click(await submitButton())
    await waitFor(() => expect(router.state.location.pathname).toBe(`/orders/${order.id}/confirmation`))
    const post = server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/checkout')!
    expect(post.body).toEqual({ payment_method: 'manual', accept_terms: true, expected_total: money(11800) })
    expect(String(post.headers['Idempotency-Key'])).toMatch(/^[A-Za-z0-9_.:-]{8,100}$/)
    expect(window.sessionStorage.getItem('checkout-key')).toBeNull()
    expect(await screen.findByRole('heading', { level: 1, name: 'Order placed' })).toBeInTheDocument()
  })

  it('blocks a double submit: two fast clicks send one request', async () => {
    const user = userEvent.setup()
    let release: (r: Response) => void = () => {}
    const server = base()
    const inner = server.fn
    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (url.pathname === '/api/v1/checkout' && init?.method === 'POST') {
        return new Promise<Response>((resolve) => {
          release = resolve
          server.calls.push({ method: 'POST', path: url.pathname, body: JSON.parse(String(init.body)), headers: {} })
        })
      }
      return inner(input, init)
    })
    renderApp('/checkout')
    await acceptTerms(user)
    const btn = await submitButton()
    await user.dblClick(btn)
    await user.click(btn)
    expect(server.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/checkout')).toHaveLength(1)
    expect(btn).toHaveAttribute('aria-busy', 'true')
    release(Response.json({ data: order }, { status: 201 }))
  })

  it('reuses the SAME Idempotency-Key when retrying after an unknown outcome (network failure), and keeps the form', async () => {
    const user = userEvent.setup()
    const server = base({ 'POST /api/v1/checkout': { status: 200, body: { data: order } } })
    const inner = server.fn
    let failed = false
    const keys: string[] = []
    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (url.pathname === '/api/v1/checkout' && init?.method === 'POST') {
        keys.push(String((init.headers as Record<string, string>)['Idempotency-Key']))
        if (!failed) {
          failed = true
          return Promise.reject(new TypeError('Failed to fetch'))
        }
      }
      return inner(input, init)
    })
    const { router } = renderApp('/checkout')
    await acceptTerms(user)
    await user.click(await submitButton())
    expect(await screen.findByText(/We couldn't confirm whether your order was placed/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View my orders' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /I agree/ })).toBeChecked()
    await user.click(await submitButton())
    await waitFor(() => expect(router.state.location.pathname).toBe(`/orders/${order.id}/confirmation`))
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
  })

  it('price_changed: shows the refreshed total, creates nothing, and needs a second press that sends the new expected_total', async () => {
    const user = userEvent.setup()
    let attempts = 0
    const newCart = makeCart({ items: [cartItem({ line_total: money(9900), unit_price: money(4950) })], subtotal: money(9900), total: money(9900) })
    const server = base({
      'POST /api/v1/checkout': () => {
        attempts += 1
        return attempts === 1
          ? { status: 409, body: { message: 'x', code: 'conflict', reason: 'price_changed', data: newCart } }
          : { status: 201, body: { data: order } }
      },
    })
    const { router } = renderApp('/checkout')
    await acceptTerms(user)
    await user.click(await submitButton())
    expect(await screen.findByText('Prices changed since you added these items. Your new total is $99.00.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/checkout')
    expect(await submitButton()).toHaveAccessibleName('Place order - $99.00')
    await user.click(await submitButton())
    await waitFor(() => expect(router.state.location.pathname).toContain('/confirmation'))
    const posts = server.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/checkout')
    expect((posts[0].body as { expected_total: unknown }).expected_total).toEqual(money(11800))
    expect((posts[1].body as { expected_total: unknown }).expected_total).toEqual(money(9900))
  })

  it('429 locks the submit button and says when to retry', async () => {
    const user = userEvent.setup()
    base({
      'POST /api/v1/checkout': { status: 429, body: { message: 'x', code: 'rate_limited' }, headers: { 'Retry-After': '30' } },
    })
    renderApp('/checkout')
    await acceptTerms(user)
    await user.click(await submitButton())
    expect(await screen.findByText('Too many attempts. Try again in 30 seconds.')).toBeInTheDocument()
    expect(await submitButton()).toHaveAttribute('aria-disabled', 'true')
  })

  it('5xx: says retrying is safe and shows the request id', async () => {
    const user = userEvent.setup()
    base({ 'POST /api/v1/checkout': { status: 500, body: { message: 'x', code: 'server_error', request_id: '01JREQ0000000000' } } })
    renderApp('/checkout')
    await acceptTerms(user)
    await user.click(await submitButton())
    expect(await screen.findByText(/Retrying is safe/)).toBeInTheDocument()
    expect(screen.getByText(/01JREQ0000000000/)).toBeInTheDocument()
  })
})

describe('mapCheckoutError (branches on top-level reason, never on message)', () => {
  const ctx = { prevCouponCode: 'SAVE10', formatMoney: fmt }
  const conflict = (reason: string, data?: unknown) =>
    new ApiError({ message: 'Anything at all', code: 'conflict', status: 409, reason, data })

  it('item_unavailable names the line from the refreshed cart', () => {
    const cart = makeCart({ items: [cartItem({ available: false })] })
    const r = mapCheckoutError(conflict('item_unavailable', cart), ctx)
    expect(r.alert?.text).toBe('API Pack is no longer available. Remove it from your cart to continue.')
    expect(r.alert?.reviewCart).toBe(true)
    expect(r.cart).toBe(cart)
  })

  it('quantity_exceeded, coupon_invalid, empty_cart, idempotency_key_reuse', () => {
    const cart = makeCart({ items: [cartItem({ quantity_exceeded: true, max_quantity: 3 })] })
    expect(mapCheckoutError(conflict('quantity_exceeded', cart), ctx).alert?.text).toBe(
      'Quantity for API Pack is above the maximum of 3.',
    )
    expect(mapCheckoutError(conflict('coupon_invalid', makeCart()), ctx).alert?.text).toBe(
      'Coupon SAVE10 no longer applies and was removed.',
    )
    const empty = mapCheckoutError(conflict('empty_cart', makeCart({ items: [] })), ctx)
    expect(empty.alert?.viewOrders).toBe(true)
    const reuse = mapCheckoutError(conflict('idempotency_key_reuse'), ctx)
    expect(reuse.resetKey).toBe(true)
  })

  it('network and timeout mean unknown outcome; 403 means the verification gate; 422 maps fields', () => {
    expect(mapCheckoutError(new ApiError({ message: 'x', code: 'network_error', status: 0 }), ctx).alert?.viewOrders).toBe(true)
    expect(mapCheckoutError(new ApiError({ message: 'x', code: 'timeout', status: 0 }), ctx).alert?.tone).toBe('warning')
    const forbidden = new ApiError({ message: 'x', code: 'forbidden', status: 403, requestId: 'req-1' })
    expect(mapCheckoutError(forbidden, { ...ctx, emailVerified: false }).needsVerification).toBe(true)
    const other = mapCheckoutError(forbidden, { ...ctx, emailVerified: true })
    expect(other.needsVerification).toBeUndefined()
    expect(other.alert).toMatchObject({ tone: 'error', text: 'x', requestId: 'req-1' })
    const r = mapCheckoutError(
      new ApiError({ message: 'x', code: 'validation_failed', status: 422, errors: { payment_method: ['Pick one'] } }),
      ctx,
    )
    expect(r.fieldErrors?.payment_method).toBe('Pick one')
    expect(r.alert).toBeNull()
  })
})

describe('idempotency key storage', () => {
  it('reuses the key for the same fingerprint, changes it when the cart or method changes, and clears', () => {
    const lines = [{ id: 12, quantity: 2 }]
    const fp = fingerprintOf(lines, 'SAVE10', 'manual')
    const k1 = getIdempotencyKey(fp)
    expect(getIdempotencyKey(fp)).toBe(k1)
    expect(getIdempotencyKey(fingerprintOf([{ id: 12, quantity: 3 }], 'SAVE10', 'manual'))).not.toBe(k1)
    const k3 = getIdempotencyKey(fingerprintOf(lines, 'SAVE10', 'test'))
    expect(k3).not.toBe(k1)
    clearIdempotencyKey()
    expect(window.sessionStorage.getItem('checkout-key')).toBeNull()
    expect(getIdempotencyKey(fp)).not.toBe(k3)
  })
})

describe('checkout while a guest-cart merge is pending (F2)', () => {
  /** Holds POST /cart/merge until the returned release() is called with a reply. */
  function holdMerge(server: ReturnType<typeof base>) {
    const inner = server.fn
    const releases: ((r: Response) => void)[] = []
    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (url.pathname === '/api/v1/cart/merge' && init?.method === 'POST') {
        server.calls.push({ method: 'POST', path: url.pathname, body: JSON.parse(String(init.body)), headers: {} })
        return new Promise<Response>((resolve) => releases.push(resolve))
      }
      return inner(input, init)
    })
    return releases
  }
  const mergeCount = (server: ReturnType<typeof base>) => server.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/cart/merge').length

  it('shows the loading skeleton (not the empty state) and no Place order while merging', async () => {
    window.localStorage.setItem('cart.v1', JSON.stringify({ v: 1, items: [{ package_id: 1, slug: 'api-pack', quantity: 1 }] }))
    const server = base({ 'GET /api/v1/cart': cartBody({ items: [] }) })
    const releases = holdMerge(server)
    const { queryClient } = renderApp('/checkout')
    await waitFor(() => expect(mergeCount(server)).toBe(1))
    // The (still empty) server cart has loaded, yet the page keeps loading.
    await waitFor(() => expect(queryClient.getQueryData(['cart', 'server'])).toBeTruthy())
    expect(await screen.findByText('Loading checkout...')).toBeInTheDocument()
    expect(screen.queryByText('Your cart is empty')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Place order/ })).toBeNull()
    // Settle the merge so nothing dangles after the test.
    releases[0](Response.json({ data: makeCart(), adjusted: [], dropped: [] }))
    expect(await screen.findByRole('button', { name: /^Place order/ })).toBeInTheDocument()
  })

  it('after a merge failure: error alert with Try again (retries the merge) and Place order stays unavailable', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('cart.v1', JSON.stringify({ v: 1, items: [{ package_id: 1, slug: 'api-pack', quantity: 1 }] }))
    const server = base()
    const releases = holdMerge(server)
    renderApp('/checkout')
    await waitFor(() => expect(mergeCount(server)).toBe(1))
    releases[0](Response.json({ message: 'x', code: 'server_error' }, { status: 500 }))

    expect(await screen.findByText("We couldn't add the items from before you logged in")).toBeInTheDocument()
    const btn = await submitButton()
    expect(btn).toHaveAttribute('aria-disabled', 'true')
    await acceptTerms(user)
    await user.click(btn)
    expect(server.count('POST', '/api/v1/checkout')).toBe(0)

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(mergeCount(server)).toBe(2))
    releases[1](Response.json({ data: makeCart(), adjusted: [], dropped: [] }))
    await waitFor(() => expect(screen.queryByText("We couldn't add the items from before you logged in")).toBeNull())
    expect(window.localStorage.getItem('cart.v1')).toBeNull()
    await waitFor(async () => expect(await submitButton()).not.toHaveAttribute('aria-disabled'))
  })

  it('if another tab already merged (cart.v1 gone), Try again lifts the gate without a new merge', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('cart.v1', JSON.stringify({ v: 1, items: [{ package_id: 1, slug: 'api-pack', quantity: 1 }] }))
    const server = base()
    const releases = holdMerge(server)
    renderApp('/checkout')
    await waitFor(() => expect(mergeCount(server)).toBe(1))
    releases[0](Response.json({ message: 'x', code: 'server_error' }, { status: 500 }))
    expect(await screen.findByText("We couldn't add the items from before you logged in")).toBeInTheDocument()

    window.localStorage.removeItem('cart.v1')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText("We couldn't add the items from before you logged in")).toBeNull())
    expect(mergeCount(server)).toBe(1)
    await waitFor(async () => expect(await submitButton()).not.toHaveAttribute('aria-disabled'))
  })

  it('Discard these items removes cart.v1 and lets the user check out the server cart', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('cart.v1', JSON.stringify({ v: 1, items: [{ package_id: 1, slug: 'api-pack', quantity: 1 }] }))
    const server = base()
    const releases = holdMerge(server)
    renderApp('/checkout')
    await waitFor(() => expect(mergeCount(server)).toBe(1))
    releases[0](Response.json({ message: 'x', code: 'server_error' }, { status: 500 }))
    expect(await screen.findByText("We couldn't add the items from before you logged in")).toBeInTheDocument()
    expect(await submitButton()).toHaveAttribute('aria-disabled', 'true')

    await user.click(screen.getByRole('button', { name: 'Discard these items' }))
    await waitFor(() => expect(screen.queryByText("We couldn't add the items from before you logged in")).toBeNull())
    expect(window.localStorage.getItem('cart.v1')).toBeNull()
    expect(mergeCount(server)).toBe(1)
    await waitFor(async () => expect(await submitButton()).not.toHaveAttribute('aria-disabled'))
  })
})

describe('checkout 403 for a verified user (F8)', () => {
  it('shows the server message and request id, not the verify-email message, and re-syncs the account', async () => {
    const user = userEvent.setup()
    const server = base({
      'POST /api/v1/checkout': {
        status: 403,
        body: { message: 'Your account is suspended.', code: 'forbidden', request_id: 'req-403-abc' },
      },
    })
    renderApp('/checkout')
    await acceptTerms(user)
    const meBefore = server.count('GET', '/api/v1/me')
    await user.click(await submitButton())
    expect(await screen.findByText(/Your account is suspended\./)).toBeInTheDocument()
    expect(screen.getByText(/Reference: req-403-abc/)).toBeInTheDocument()
    expect(screen.queryByText('Verify your email to place your order.')).toBeNull()
    await waitFor(() => expect(server.count('GET', '/api/v1/me')).toBeGreaterThan(meBefore))
  })
})
