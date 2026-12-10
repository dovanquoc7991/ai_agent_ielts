import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { cartBody, cartItem, makeCart, makeOrder, manualMethod, money, testMethod } from '../../test/commerceHelpers'
import { makePackage, polyfillDialog } from '../../test/helpers'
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
  it('sends guests to the sign-in dialog over the home page with next keeping the ?package query', async () => {
    const server = mockServer({})
    const { router } = renderApp('/checkout?package=api-pack')
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fcheckout%3Fpackage%3Dapi-pack'))
    expect(router.state.location.pathname).toBe('/')
    expect(server.calls.some((c) => c.path.startsWith('/api/v1/cart'))).toBe(false)
  })

  it('shows "Nothing to check out yet" with a Browse packages link when the cart is empty (h1 stays Checkout)', async () => {
    base({ 'GET /api/v1/cart': cartBody({ items: [] }) })
    renderApp('/checkout')
    expect(await screen.findByText('Nothing to check out yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse packages' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('link', { name: /cart/i })).toBeNull()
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
    expect(
      await screen.findByRole('checkbox', { name: /I agree to the Terms of Service and Refund policy/ }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Terms of Service|Refund policy/ })).toBeNull()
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
    expect(r.alert?.text).toBe('API Pack is no longer available. Choose another package to continue.')
    expect(r.alert?.browsePackages).toBe(true)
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

describe('Buy now: checkout with ?package=<slug>', () => {
  const pkgReply = (over: Record<string, unknown> = {}) => ({ body: { data: makePackage(over), related: [] } })

  it('replaces the cart once (DELETE /cart, then POST one unit), drops the param and shows that package', async () => {
    const server = base({
      'GET /api/v1/packages/api-pack': pkgReply(),
      'DELETE /api/v1/cart': cartBody({ items: [] }),
      'POST /api/v1/cart/items': cartBody({ items: [cartItem({ quantity: 1, max_quantity: 1, line_total: money(5900) })], subtotal: money(5900), total: money(5900) }),
    })
    const { router } = renderApp('/checkout?package=api-pack')
    expect(await submitButton()).toHaveAccessibleName('Place order - $59.00')
    expect(router.state.location.pathname).toBe('/checkout')
    expect(router.state.location.search).toBe('')
    const cartCalls = server.calls.filter((c) => c.path.startsWith('/api/v1/cart')).map((c) => `${c.method} ${c.path}`)
    expect(cartCalls).toEqual(['DELETE /api/v1/cart', 'POST /api/v1/cart/items'])
    const add = server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/cart/items')
    expect(add?.body).toEqual({ package_id: 1, quantity: 1 })
    expect(screen.queryByRole('group', { name: /Quantity for/ })).toBeNull()
  })

  it('shows the quantity stepper only when the package allows more than one per order', async () => {
    base({
      'GET /api/v1/packages/api-pack': pkgReply({ max_quantity_per_order: 5 }),
      'DELETE /api/v1/cart': cartBody({ items: [] }),
      'POST /api/v1/cart/items': cartBody({ items: [cartItem({ quantity: 1, max_quantity: 5 })] }),
    })
    renderApp('/checkout?package=api-pack')
    expect(await screen.findByRole('group', { name: 'Quantity for API Pack' })).toBeInTheDocument()
  })

  it('an unknown package shows an error with a Browse packages link and leaves the cart alone', async () => {
    const server = base({ 'GET /api/v1/packages/gone': { status: 404, body: { message: 'Not found', code: 'not_found' } } })
    renderApp('/checkout?package=gone')
    expect(await screen.findByText(/This package is no longer available\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse packages' })).toHaveAttribute('href', '/packages')
    expect(server.count('DELETE', '/api/v1/cart')).toBe(0)
    expect(screen.queryByRole('button', { name: /^Place order/ })).toBeNull()
  })

  it('a throttled add says to try again in a moment', async () => {
    base({
      'GET /api/v1/packages/api-pack': pkgReply(),
      'DELETE /api/v1/cart': cartBody({ items: [] }),
      'POST /api/v1/cart/items': { status: 429, body: { message: 'x', code: 'rate_limited' }, headers: { 'Retry-After': '5' } },
    })
    renderApp('/checkout?package=api-pack')
    expect(await screen.findByText(/Too many requests\. Try again in a moment\./)).toBeInTheDocument()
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
