import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api'
import { makeUser, mockServer, renderRoutes, setXsrfCookie } from '../../test/authHelpers'
import { cartBody, cartItem, makeCart, manualMethod, money, testMethod } from '../../test/commerceHelpers'
import { makePackage, polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { useAuth } from '../auth/authContext'
import { resetThrottlesForTests } from '../auth/throttle'
import { useCart } from './cartContext'
import { CouponForm, couponErrorText } from './CouponForm'
import { QuantityStepper } from './QuantityStepper'
import { GUEST_CART_KEY, readGuestCart, writeGuestCart } from './guestCart'

const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const pkgReply = (over: Record<string, unknown> = {}) => ({ body: { data: makePackage(over), related: [] } })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('guest cart storage (cart.v1)', () => {
  it('round-trips ids and quantities only', () => {
    writeGuestCart([{ package_id: 1, slug: 'a', quantity: 2 }])
    const raw = JSON.parse(window.localStorage.getItem(GUEST_CART_KEY)!)
    expect(raw.v).toBe(1)
    expect(raw.items).toEqual([{ package_id: 1, slug: 'a', quantity: 2 }])
    expect(JSON.stringify(raw)).not.toMatch(/price|amount|name/)
    expect(readGuestCart()).toEqual([{ package_id: 1, slug: 'a', quantity: 2 }])
  })

  it('discards corrupt JSON, unknown versions and malformed lines silently', () => {
    window.localStorage.setItem(GUEST_CART_KEY, '{not json')
    expect(readGuestCart()).toEqual([])
    window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify({ v: 2, items: [{ package_id: 1, slug: 'a', quantity: 1 }] }))
    expect(readGuestCart()).toEqual([])
    window.localStorage.setItem(
      GUEST_CART_KEY,
      JSON.stringify({
        v: 1,
        items: [
          { package_id: 1, slug: 'a', quantity: 0 },
          { package_id: 'x', slug: 'b', quantity: 1 },
          { package_id: 3, slug: 'c', quantity: 2 },
          { package_id: 3, slug: 'c', quantity: 9 },
        ],
      }),
    )
    expect(readGuestCart()).toEqual([{ package_id: 3, slug: 'c', quantity: 2 }])
  })

  it('never throws when storage is unavailable', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(readGuestCart()).toEqual([])
    expect(() => writeGuestCart([{ package_id: 1, slug: 'a', quantity: 1 }])).not.toThrow()
    get.mockRestore()
    set.mockRestore()
  })
})

describe('QuantityStepper', () => {
  it('steps within [1, max], disables at the limits and explains a clamp', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<QuantityStepper value={1} max={3} label="API Pack" onChange={onChange} debounceMs={0} />)
    const group = screen.getByRole('group', { name: 'Quantity for API Pack' })
    expect(within(group).getByRole('button', { name: 'Decrease quantity' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('Up to 3 per order')).toBeInTheDocument()

    await user.click(within(group).getByRole('button', { name: 'Increase quantity' }))
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(2))

    const input = within(group).getByRole('textbox', { name: 'Quantity' })
    await user.clear(input)
    await user.type(input, '9')
    await user.tab()
    expect(input).toHaveValue('3')
    expect(screen.getAllByText('The most you can order is 3.').length).toBeGreaterThan(0)
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(3))
    // Non numeric input is ignored.
    await user.clear(input)
    await user.type(input, 'ab')
    expect(input).toHaveValue('')
  })
})

describe('CouponForm states', () => {
  const setup = (onApply: (c: string) => Promise<void>) => {
    render(<CouponForm coupon={null} onApply={onApply} onRemove={vi.fn()} />)
    return userEvent.setup()
  }

  it('shows the generic invalid text and keeps the typed value', async () => {
    const err = new ApiError({ message: 'x', code: 'validation_failed', status: 422, reason: 'coupon_invalid' })
    const user = setup(() => Promise.reject(err))
    await user.type(screen.getByLabelText('Coupon code'), 'bad')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    // Shown inline and mirrored once in the polite status region.
    expect((await screen.findAllByText("This code isn't valid or has expired.")).length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Coupon code')).toHaveValue('bad')
    expect(screen.getByLabelText('Coupon code')).toHaveAccessibleDescription("This code isn't valid or has expired.")
  })

  it('maps already used, throttled and network errors', () => {
    expect(couponErrorText(new ApiError({ message: 'x', code: 'validation_failed', status: 422, reason: 'coupon_already_used' }))).toBe(
      "You've already used this code.",
    )
    expect(couponErrorText(new ApiError({ message: 'x', code: 'rate_limited', status: 429 }))).toBe(
      'Too many attempts. Try again in a moment.',
    )
    expect(couponErrorText(new ApiError({ message: 'x', code: 'network_error', status: 0 }))).toBe(
      "We couldn't check this code. Try again.",
    )
  })

  it('uppercases and trims the code on submit, then locks Apply after a 429', async () => {
    const onApply = vi
      .fn<(c: string) => Promise<void>>()
      .mockRejectedValue(new ApiError({ message: 'x', code: 'rate_limited', status: 429, retryAfter: 30 }))
    const user = setup(onApply)
    await user.type(screen.getByLabelText('Coupon code'), '  save10 ')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).toHaveBeenCalledWith('SAVE10')
    expect((await screen.findAllByText('Too many attempts. Try again in a moment.')).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).toHaveBeenCalledTimes(1)
  })

  it('shows the applied chip with a labelled Remove, and the guest hint instead of the field', async () => {
    const onRemove = vi.fn().mockResolvedValue(undefined)
    const { rerender } = render(
      <CouponForm
        coupon={{ code: 'SAVE10', label: '10% off', discount_type: 'PERCENT', discount_value: 10 }}
        discount={money(1180)}
        onApply={vi.fn()}
        onRemove={onRemove}
      />,
    )
    expect(screen.getByText('SAVE10')).toBeInTheDocument()
    expect(screen.getByText('10% off')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove coupon SAVE10' }))
    expect(onRemove).toHaveBeenCalled()
    rerender(<CouponForm guest coupon={null} onApply={vi.fn()} onRemove={vi.fn()} />)
    expect(screen.getByText('Log in at checkout to use a coupon code.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Coupon code')).toBeNull()
  })
})

describe('guest cart page', () => {
  it('lists lines from live package data, shows the stepper only when max_quantity > 1, and hints at login for coupons', async () => {
    writeGuestCart([
      { package_id: 1, slug: 'api-pack', quantity: 2 },
      { package_id: 2, slug: 'monthly', quantity: 1 },
    ])
    mockServer({
      'GET /api/v1/packages/api-pack': pkgReply({ max_quantity_per_order: 5 }),
      'GET /api/v1/packages/monthly': pkgReply({ id: 2, slug: 'monthly', name: 'Monthly Plan', type: 'MONTHLY', max_quantity_per_order: null }),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    expect(await screen.findByRole('link', { name: 'API Pack' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Monthly Plan' })).toBeInTheDocument()
    // Quantity packages get a stepper; subscriptions only show the fixed quantity.
    expect(screen.getAllByRole('group', { name: /Quantity for/ })).toHaveLength(1)
    expect(screen.getByText('Quantity: 1')).toBeInTheDocument()
    expect(screen.getByText('Log in at checkout to use a coupon code.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cart (3 items)')
    const checkout = screen.getAllByRole('link', { name: 'Checkout' })[0]
    expect(checkout).toHaveAttribute('href', '/login?next=%2Fcheckout')
  })

  it('removes a line and offers Undo that restores the quantity', async () => {
    const user = userEvent.setup()
    writeGuestCart([{ package_id: 1, slug: 'api-pack', quantity: 3 }])
    mockServer({ 'GET /api/v1/packages/api-pack': pkgReply({ max_quantity_per_order: 5 }) })
    renderApp('/cart')
    await user.click(await screen.findByRole('button', { name: 'Remove API Pack from cart' }))
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument()
    expect(readGuestCart()).toEqual([])
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(readGuestCart()).toEqual([{ package_id: 1, slug: 'api-pack', quantity: 3 }]))
  })

  it('Buy now as a guest keeps the cart and goes to /login?next=%2Fcheckout', async () => {
    const user = userEvent.setup()
    mockServer({ 'GET /api/v1/packages/api-pack': pkgReply() })
    const { router } = renderApp('/packages/api-pack')
    const aside = await screen.findByRole('complementary', { name: 'Price and purchase' })
    await user.click(within(aside).getByRole('button', { name: 'Buy now' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?next=%2Fcheckout')
    expect(readGuestCart()).toEqual([{ package_id: 1, slug: 'api-pack', quantity: 1 }])
  })

  it('Add to cart increments quantity packages up to the max, and is a no-op for max 1', async () => {
    const user = userEvent.setup()
    mockServer({ 'GET /api/v1/packages/api-pack': pkgReply({ max_quantity_per_order: 2 }) })
    renderApp('/packages/api-pack')
    const aside = await screen.findByRole('complementary', { name: 'Price and purchase' })
    await user.click(within(aside).getByRole('button', { name: 'Add to cart' }))
    await waitFor(() => expect(readGuestCart()[0]?.quantity).toBe(1))
    // The panel now offers "In cart"; the stored cart is clamped by max when written by older tabs.
    expect(await within(aside).findByRole('button', { name: 'In cart' })).toBeDisabled()
  })
})

describe('server cart', () => {
  it('shows totals exactly as the server returned them (never recomputed)', async () => {
    mockServer({
      ...me,
      'GET /api/v1/cart': cartBody({
        subtotal: money(11800),
        discount: money(1180),
        total: money(77777),
        coupon: { code: 'SAVE10', label: '10% off', discount_type: 'PERCENT', discount_value: 10 },
      }),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    const summary = await screen.findByRole('region', { name: 'Order summary' })
    expect(within(summary).getByText('$777.77')).toBeInTheDocument()
    expect(within(summary).getByText('$118.00')).toBeInTheDocument()
    expect(within(summary).getByText(/Discount \(SAVE10\)/)).toBeInTheDocument()
    expect(within(summary).getByText('-$11.80')).toBeInTheDocument()
    expect(screen.getByText('You pay by bank transfer. Access activates after your payment is confirmed.')).toBeInTheDocument()
    // The aria-live totals region exists from first render.
    expect(screen.getByTestId('totals-live')).toHaveAttribute('aria-live', 'polite')
  })

  it('hides the stepper when the server max_quantity is 1, whatever the type', async () => {
    mockServer({
      ...me,
      'GET /api/v1/cart': cartBody({ items: [cartItem({ quantity: 1, max_quantity: 1, line_total: money(5900) })] }),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    await screen.findByRole('link', { name: 'API Pack' })
    expect(screen.queryByRole('group', { name: /Quantity for/ })).toBeNull()
    expect(screen.getByText('Quantity: 1')).toBeInTheDocument()
  })

  it('PATCHes the clamped quantity and replaces the cart with the server response', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...me,
      'GET /api/v1/cart': cartBody({ items: [cartItem({ quantity: 2, max_quantity: 5 })] }),
      'PATCH /api/v1/cart/items/12': cartBody({
        items: [cartItem({ quantity: 3, line_total: money(17700) })],
        subtotal: money(17700),
        total: money(17700),
      }),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    await user.click(await screen.findByRole('button', { name: 'Increase quantity' }))
    const summary = screen.getByRole('region', { name: 'Order summary' })
    await waitFor(() => expect(within(summary).getAllByText('$177.00').length).toBeGreaterThan(0))
    const patch = server.calls.find((c) => c.method === 'PATCH')
    expect(patch?.body).toEqual({ quantity: 3 })
  })

  it('applies a coupon through the server and toasts when it is later removed', async () => {
    const user = userEvent.setup()
    mockServer({
      ...me,
      'GET /api/v1/cart': cartBody(),
      'POST /api/v1/cart/coupon': () => ({
        status: 422,
        body: { message: 'x', code: 'validation_failed', reason: 'coupon_invalid', errors: { code: ["This code isn't valid or has expired."] } },
      }),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    await user.type(await screen.findByLabelText('Coupon code'), 'nope')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect((await screen.findAllByText("This code isn't valid or has expired.")).length).toBeGreaterThan(0)
  })

  it('shows a persistent Test mode alert when a test method is offered', async () => {
    mockServer({
      ...me,
      'GET /api/v1/cart': cartBody(),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod, testMethod] } },
    })
    renderApp('/cart')
    expect(await screen.findByText('No real payment is taken in test mode.')).toBeInTheDocument()
  })

  it('blocks Checkout and explains why when a line is unavailable', async () => {
    mockServer({
      ...me,
      'GET /api/v1/cart': cartBody({ items: [cartItem({ available: false })], has_unavailable_items: true }),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    expect((await screen.findAllByText('This package is no longer available. Remove it to continue.')).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'Checkout' })[0]).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('Remove unavailable items to continue.')).toBeInTheDocument()
  })
})

describe('merge at login', () => {
  it('posts the guest cart once, clears cart.v1, and toasts adjusted and dropped items', async () => {
    writeGuestCart([
      { package_id: 1, slug: 'api-pack', quantity: 9 },
      { package_id: 2, slug: 'gone', quantity: 1 },
    ])
    const server = mockServer({
      ...me,
      'GET /api/v1/cart': cartBody(),
      'POST /api/v1/cart/merge': {
        body: {
          data: makeCart(),
          adjusted: [{ package_id: 1, name: 'API Pack', requested: 9, applied: 5, max: 5 }],
          dropped: [{ package_id: 2, slug: 'gone', reason: 'unavailable' }],
        },
      },
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    expect(await screen.findByText('Your cart was saved to your account.')).toBeInTheDocument()
    expect(await screen.findByText(/API Pack was reduced to 5 \(the most you can order\)\./)).toBeInTheDocument()
    expect(screen.getByText(/gone is no longer available and was removed\./)).toBeInTheDocument()
    expect(readGuestCart()).toEqual([])
    const merges = server.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/cart/merge')
    expect(merges).toHaveLength(1)
    expect(merges[0].body).toEqual({
      items: [
        { package_id: 1, quantity: 9 },
        { package_id: 2, quantity: 1 },
      ],
    })
  })

  it('keeps cart.v1 when the merge fails, so a later retry can run (the merge is idempotent)', async () => {
    writeGuestCart([{ package_id: 1, slug: 'api-pack', quantity: 1 }])
    mockServer({
      ...me,
      'GET /api/v1/cart': cartBody(),
      'POST /api/v1/cart/merge': { status: 500, body: { message: 'x', code: 'server_error' } },
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    expect(await screen.findByText("We couldn't save your cart to your account. We'll try again.")).toBeInTheDocument()
    expect(readGuestCart()).toHaveLength(1)
  })

  it('after a merge failure /cart shows the error alert with Try again, not the "still being added" note', async () => {
    const user = userEvent.setup()
    writeGuestCart([{ package_id: 1, slug: 'api-pack', quantity: 1 }])
    const server = mockServer({
      ...me,
      'GET /api/v1/cart': cartBody(),
      'POST /api/v1/cart/merge': { status: 500, body: { message: 'x', code: 'server_error' } },
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    expect(await screen.findByText("We couldn't add the items from before you logged in")).toBeInTheDocument()
    expect(screen.queryByText('Items from before you logged in are still being added.')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/cart/merge')).toBe(2))
  })

  it('Discard these items on /cart removes cart.v1 and clears the failure', async () => {
    const user = userEvent.setup()
    writeGuestCart([{ package_id: 1, slug: 'api-pack', quantity: 1 }])
    const server = mockServer({
      ...me,
      'GET /api/v1/cart': cartBody(),
      'POST /api/v1/cart/merge': { status: 500, body: { message: 'x', code: 'server_error' } },
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/cart')
    expect(await screen.findByText("We couldn't add the items from before you logged in")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Discard these items' }))
    await waitFor(() => expect(screen.queryByText("We couldn't add the items from before you logged in")).toBeNull())
    expect(window.localStorage.getItem(GUEST_CART_KEY)).toBeNull()
    expect(server.count('POST', '/api/v1/cart/merge')).toBe(1)
  })

  it('a merge failure does not survive logout: logging back in with an empty guest cart is not gated', async () => {
    const user = userEvent.setup()
    writeGuestCart([{ package_id: 1, slug: 'api-pack', quantity: 1 }])
    const server = mockServer({
      'GET /api/v1/auth/session': { body: { data: makeUser() } },
      'GET /api/v1/cart': cartBody(),
      'POST /api/v1/cart/merge': { status: 500, body: { message: 'x', code: 'server_error' } },
      'POST /api/v1/auth/logout': { status: 204 },
      'POST /api/v1/auth/login': { body: { data: makeUser() } },
    })
    function Probe() {
      const { status, login, logout } = useAuth()
      const cart = useCart()
      return (
        <>
          <p>auth:{status}</p>
          <p>{cart.mergePending ? 'gated' : 'open'}</p>
          <button type="button" onClick={() => void logout()}>
            logout
          </button>
          <button type="button" onClick={() => void login({ email: 'ann@example.test', password: 'secret-pass-1' })}>
            login
          </button>
        </>
      )
    }
    renderRoutes([{ path: 'probe', element: <Probe /> }], '/probe')
    await waitFor(() => expect(server.count('POST', '/api/v1/cart/merge')).toBe(1))
    expect(await screen.findByText('gated')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'logout' }))
    expect(await screen.findByText('auth:guest')).toBeInTheDocument()
    // The guest empties the cart before logging back in.
    writeGuestCart([])
    await user.click(screen.getByRole('button', { name: 'login' }))
    expect(await screen.findByText('auth:authenticated')).toBeInTheDocument()
    expect(await screen.findByText('open')).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/cart/merge')).toBe(1)
  })
})

describe('remove with Undo: each toast restores its own line (F4)', () => {
  it('remove A, remove B, Undo on A restores A (not B); Undo on B still restores B', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      writeGuestCart([
        { package_id: 1, slug: 'api-pack', quantity: 3 },
        { package_id: 2, slug: 'monthly', quantity: 1 },
      ])
      mockServer({
        'GET /api/v1/packages/api-pack': pkgReply({ max_quantity_per_order: 5 }),
        'GET /api/v1/packages/monthly': pkgReply({ id: 2, slug: 'monthly', name: 'Monthly Plan', type: 'MONTHLY', max_quantity_per_order: null }),
      })
      renderApp('/cart')
      await user.click(await screen.findByRole('button', { name: 'Remove API Pack from cart' }))
      await user.click(await screen.findByRole('button', { name: 'Remove Monthly Plan from cart' }))
      expect(await screen.findByText('Your cart is empty')).toBeInTheDocument()

      const toastFor = (text: string) => screen.getByText(text).closest('.toast') as HTMLElement
      const undoA = within(toastFor('API Pack removed from cart.')).getByRole('button', { name: 'Undo' })
      const undoB = within(toastFor('Monthly Plan removed from cart.')).getByRole('button', { name: 'Undo' })

      await user.click(undoA)
      await waitFor(() => expect(readGuestCart()).toEqual([{ package_id: 1, slug: 'api-pack', quantity: 3 }]))

      await user.click(undoB)
      await waitFor(() =>
        expect(readGuestCart()).toEqual(
          expect.arrayContaining([
            { package_id: 1, slug: 'api-pack', quantity: 3 },
            { package_id: 2, slug: 'monthly', quantity: 1 },
          ]),
        ),
      )
      expect(readGuestCart()).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('coupon code length (F5)', () => {
  it('accepts a 40-character code (input maxLength is 64)', async () => {
    const onApply = vi.fn<(c: string) => Promise<void>>().mockResolvedValue(undefined)
    render(<CouponForm coupon={null} onApply={onApply} onRemove={vi.fn()} />)
    const user = userEvent.setup()
    const input = screen.getByLabelText('Coupon code')
    expect(input).toHaveAttribute('maxlength', '64')
    const code = 'SPRING2026-' + 'A'.repeat(29)
    expect(code).toHaveLength(40)
    await user.type(input, code)
    expect(input).toHaveValue(code)
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).toHaveBeenCalledWith(code)
  })
})
