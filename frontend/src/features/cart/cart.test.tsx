import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { cartBody, cartItem, manualMethod, money, testMethod } from '../../test/commerceHelpers'
import { makePackage, polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { CouponForm, couponErrorText } from './CouponForm'
import { QuantityStepper } from './QuantityStepper'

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

  it('shows the applied chip with a labelled Remove', async () => {
    const onRemove = vi.fn().mockResolvedValue(undefined)
    render(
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
  })
})

describe('Buy now', () => {
  it('as a guest opens the sign-in dialog with next=/checkout?package=<slug> and stores nothing locally', async () => {
    const user = userEvent.setup()
    mockServer({ 'GET /api/v1/packages/api-pack': pkgReply() })
    const { router } = renderApp('/packages/api-pack')
    const aside = await screen.findByRole('complementary', { name: 'Price and purchase' })
    expect(within(aside).queryByRole('button', { name: 'Add to cart' })).toBeNull()
    await user.click(within(aside).getByRole('button', { name: 'Buy now' }))
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fcheckout%3Fpackage%3Dapi-pack'))
    expect(router.state.location.pathname).toBe('/packages/api-pack')
    expect(window.localStorage.getItem('cart.v1')).toBeNull()
  })

  it('signed in goes straight to /checkout?package=<slug>', async () => {
    const user = userEvent.setup()
    mockServer({
      ...me,
      'GET /api/v1/packages/api-pack': pkgReply(),
      'DELETE /api/v1/cart': cartBody({ items: [] }),
      'POST /api/v1/cart/items': cartBody(),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    const { router } = renderApp('/packages/api-pack')
    const aside = await screen.findByRole('complementary', { name: 'Price and purchase' })
    await user.click(within(aside).getByRole('button', { name: 'Buy now' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/checkout'))
  })

  it('/cart redirects to the package catalog', async () => {
    mockServer({})
    const { router } = renderApp('/cart')
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'))
  })
})

describe('server cart on checkout', () => {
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
    renderApp('/checkout')
    const summary = await screen.findByRole('region', { name: 'Order summary' })
    expect(within(summary).getByText('$777.77')).toBeInTheDocument()
    // Subtotal (and the line total) from the server.
    expect(within(summary).getAllByText('$118.00').length).toBeGreaterThan(0)
    expect(within(summary).getByText(/Discount \(SAVE10\)/)).toBeInTheDocument()
    expect(within(summary).getByText('-$11.80')).toBeInTheDocument()
    expect(screen.getByText("You won't be charged online. You pay by bank transfer after this step.")).toBeInTheDocument()
    // The aria-live totals region exists from first render.
    expect(screen.getByTestId('totals-live')).toHaveAttribute('aria-live', 'polite')
  })

  it('hides the stepper when the server max_quantity is 1, whatever the type', async () => {
    mockServer({
      ...me,
      'GET /api/v1/cart': cartBody({ items: [cartItem({ quantity: 1, max_quantity: 1, line_total: money(5900) })] }),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/checkout')
    await screen.findByText('API Pack')
    expect(screen.queryByRole('group', { name: /Quantity for/ })).toBeNull()
    expect(screen.getByText('x1')).toBeInTheDocument()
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
    renderApp('/checkout')
    await user.click(await screen.findByRole('button', { name: 'Increase quantity' }))
    const summary = screen.getByRole('region', { name: 'Order summary' })
    await waitFor(() => expect(within(summary).getAllByText('$177.00').length).toBeGreaterThan(0))
    const patch = server.calls.find((c) => c.method === 'PATCH')
    expect(patch?.body).toEqual({ quantity: 3 })
  })

  it('applies a coupon through the server and shows its error inline', async () => {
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
    renderApp('/checkout')
    await user.type(await screen.findByRole('textbox', { name: 'Coupon code' }), 'nope')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect((await screen.findAllByText("This code isn't valid or has expired.")).length).toBeGreaterThan(0)
  })

  it('shows a persistent Test mode alert when a test method is offered', async () => {
    mockServer({
      ...me,
      'GET /api/v1/cart': cartBody(),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod, testMethod] } },
    })
    renderApp('/checkout')
    expect(await screen.findByText('No real payment is taken in test mode.')).toBeInTheDocument()
  })

  it('blocks Place order and explains why when a line is unavailable', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...me,
      'GET /api/v1/cart': cartBody({ items: [cartItem({ available: false })], has_unavailable_items: true }),
      'GET /api/v1/payment-methods': { body: { data: [manualMethod] } },
    })
    renderApp('/checkout')
    expect(await screen.findByText('This package is no longer available. Choose another package to continue.')).toBeInTheDocument()
    // Unavailable lines get no stepper.
    expect(screen.queryByRole('group', { name: /Quantity for/ })).toBeNull()
    const btn = await screen.findByRole('button', { name: /^Place order/ })
    expect(btn).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('checkbox', { name: /I agree/ }))
    await user.click(btn)
    expect(server.count('POST', '/api/v1/checkout')).toBe(0)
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
