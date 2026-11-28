import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { makeOrder, makePayment, money } from '../../test/commerceHelpers'
import { mockFetch, polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { filterMethods } from '../commerce/usePaymentMethods'
import { PaymentInstructions, plainAmount } from './PaymentInstructions'
import { statusContent } from './statusModel'
import { POLL_CAP_MS, useOrderPolling } from './useOrderPolling'

const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const ORDER = makeOrder()
const path = `/dashboard/orders/${ORDER.id}`
const orderKey = `GET /api/v1/account/orders/${ORDER.id}`

const server = (order: unknown, extra: Record<string, ServerReply> = {}) =>
  mockServer({ ...me, [orderKey]: { body: { data: order } }, ...extra })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('PaymentInstructions renders server text as PLAIN TEXT', () => {
  it('never turns an XSS attempt into elements', () => {
    const evil = '<img src=x onerror="alert(1)"><script>window.__pwned = true</script><b>bold</b>'
    const payment = makePayment({
      instructions: { text: `Pay here ${evil}`, fields: [{ label: '<i>IBAN</i>', value: `XX00 ${evil}` }] },
    })
    const { container } = render(
      <MemoryRouter>
        <PaymentInstructions order={{ number: 'ORD-1', total: money(11800) }} payment={payment} />
      </MemoryRouter>,
    )
    expect(container.querySelector('img, script, b, i')).toBeNull()
    expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined()
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">')
    expect(container.textContent).toContain('<script>window.__pwned = true</script>')
    expect(container.textContent).toContain('<i>IBAN</i>')
    expect(container.innerHTML).not.toContain('<img')
  })

  it('shows amount and reference from the payload with copy buttons only when the clipboard exists', () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn() } })
    render(
      <MemoryRouter>
        <PaymentInstructions order={{ number: 'ORD-1', total: money(11800) }} payment={makePayment()} />
      </MemoryRouter>,
    )
    expect(screen.getByText('$118.00')).toBeInTheDocument()
    expect(screen.getByText('ORD-7K3M9QXA')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy amount' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy payment reference' })).toBeInTheDocument()
    expect(plainAmount(money(11800))).toBe('118.00')
  })

  it('unconfigured instructions: tells the customer to contact support, invents nothing', () => {
    render(
      <MemoryRouter>
        <PaymentInstructions
          order={{ number: 'ORD-9', total: money(100) }}
          payment={makePayment({ instructions: null })}
          contactEmail="help@example.test"
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Bank details not available yet')).toBeInTheDocument()
    expect(screen.getByText(/Contact us with your order number ORD-9/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'help@example.test' })).toHaveAttribute('href', 'mailto:help@example.test')
    expect(screen.queryByText('Bank details')).toBeNull()
  })
})

describe('status copy', () => {
  it('never says "confirmed" while payment is not PAID', () => {
    const pending = statusContent({ status: 'PENDING', payment_status: 'PENDING', number: 'ORD-1', payment: makePayment() })
    expect(pending.heading).toBe('Order placed')
    expect(pending.body).toMatch(/Your access activates after your payment is confirmed/)
    expect(pending.heading).not.toMatch(/confirmed/i)
    const paid = statusContent({ status: 'CONFIRMED', payment_status: 'PAID', number: 'ORD-1', payment: makePayment({ status: 'PAID' }) })
    expect(paid.heading).toBe('Payment confirmed')
    const testPaid = statusContent({
      status: 'CONFIRMED',
      payment_status: 'PAID',
      number: 'ORD-1',
      payment: makePayment({ is_test: true, status: 'PAID' }),
    })
    expect(testPaid.body).toBe('Test payment completed. No money was taken.')
    expect(statusContent({ status: 'PENDING', payment_status: 'FAILED', number: 'ORD-1', payment: null }).body).toContain('ORD-1')
  })
})

describe('order pages', () => {
  it('detail: price-snapshot items, separate status chips, API timeline and plain-text instructions', async () => {
    server(
      makeOrder({
        coupon_code: 'SAVE10',
        discount: money(1180),
        total: money(10620),
        payment: makePayment({ instructions: { text: '<b>not bold</b>', fields: [] } }),
        timeline: [
          { event: 'order.created', at: '2026-11-28T10:00:00+00:00' },
          { event: 'payment.created', at: '2026-11-28T10:00:00+00:00' },
        ],
      }),
    )
    renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: 'Order ORD-7K3M9QXA' })).toBeInTheDocument()
    expect(screen.getByText('Order status')).toBeInTheDocument()
    expect(screen.getByText('Payment status')).toBeInTheDocument()
    expect(screen.getByText(/Your access activates after your payment is confirmed/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'How to pay' })).toBeInTheDocument()
    expect(screen.getByText('<b>not bold</b>')).toBeInTheDocument()
    expect(screen.getAllByText('API Pack').length).toBeGreaterThan(0)
    expect(screen.getByText(/Discount \(SAVE10\)/)).toBeInTheDocument()
    expect(screen.getAllByText('$106.20').length).toBeGreaterThan(0)
    const timeline = screen.getByRole('heading', { name: 'Timeline' }).closest('section')!
    expect(within(timeline).getByText('Order placed')).toBeInTheDocument()
    expect(within(timeline).getByText('Awaiting payment confirmation')).toBeInTheDocument()
    expect(within(timeline).getByText('Activates after payment is confirmed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check status' })).toBeInTheDocument()
  })

  it('404 / foreign order: "Order not found"', async () => {
    mockServer({ ...me })
    renderApp(path)
    expect(await screen.findByText('Order not found')).toBeInTheDocument()
    expect(screen.getByText("This order doesn't exist or isn't on your account.")).toBeInTheDocument()
  })

  it('paid orders have no cancel button', async () => {
    server(makeOrder({ status: 'CONFIRMED', payment_status: 'PAID', payment: makePayment({ status: 'PAID', instructions: null }) }))
    renderApp(path)
    await screen.findByRole('heading', { level: 1, name: 'Order ORD-7K3M9QXA' })
    expect(screen.queryByRole('button', { name: /Cancel/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'How to pay' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Check status' })).toBeNull()
    expect(screen.getByText(/Refunds are handled by our team/)).toBeInTheDocument()
  })

  it('confirmation page: "Order placed" heading with instructions and the access-after-payment message', async () => {
    server(ORDER)
    renderApp(`/orders/${ORDER.id}/confirmation`)
    expect(await screen.findByRole('heading', { level: 1, name: 'Order placed' })).toBeInTheDocument()
    expect(screen.getByText(/This isn't instant/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel this order' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View order' })).toHaveAttribute('href', `/dashboard/orders/${ORDER.id}`)
  })
})

describe('cancel own pending order', () => {
  it('confirms in a dialog (Keep order is focused), cancels, then shows the cancelled state', async () => {
    const user = userEvent.setup()
    const cancelled = makeOrder({
      status: 'CANCELLED',
      payment_status: 'CANCELLED',
      cancelled_at: '2026-11-28T11:00:00+00:00',
      payment: makePayment({ status: 'CANCELLED', instructions: null }),
    })
    const s = server(ORDER, { [`POST /api/v1/account/orders/${ORDER.id}/cancel`]: { body: { data: cancelled } } })
    renderApp(path)
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Cancel this order?' })
    expect(within(dialog).getByRole('button', { name: 'Keep order' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }))
    expect((await screen.findAllByText('Order cancelled.')).length).toBeGreaterThan(0) // toast + live region
    expect(s.count('POST', `/api/v1/account/orders/${ORDER.id}/cancel`)).toBe(1)
    expect(await screen.findByText(/This order was cancelled and no access was activated/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check status' })).toBeNull()
  })

  it('409 order_not_cancellable: closes the dialog and explains the payment was just confirmed', async () => {
    const user = userEvent.setup()
    server(ORDER, {
      [`POST /api/v1/account/orders/${ORDER.id}/cancel`]: {
        status: 409,
        body: { message: 'x', code: 'conflict', reason: 'order_not_cancellable' },
      },
    })
    renderApp(path)
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }))
    expect(await screen.findByText("This order can't be cancelled because its payment was just confirmed.")).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('5xx keeps the dialog open with an error and re-enables the button', async () => {
    const user = userEvent.setup()
    server(ORDER, {
      [`POST /api/v1/account/orders/${ORDER.id}/cancel`]: { status: 500, body: { message: 'x', code: 'server_error' } },
    })
    renderApp(path)
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }))
    expect(await within(dialog).findByText("We couldn't cancel this order. Try again.")).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Cancel order' })).not.toHaveAttribute('aria-busy')
  })
})

describe('test provider UI gating', () => {
  const testOrder = makeOrder({
    payment: makePayment({ provider: 'test', method: 'test', is_test: true, instructions: { text: 'Test mode', fields: [] } }),
  })

  it('shows "Complete test payment" ONLY when the order payload says is_test, and calls test-complete', async () => {
    const user = userEvent.setup()
    const paid = makeOrder({
      status: 'CONFIRMED',
      payment_status: 'PAID',
      payment: makePayment({ provider: 'test', method: 'test', is_test: true, status: 'PAID', instructions: null }),
    })
    const s = server(testOrder, { 'POST /api/v1/payments/01JPAY00000000000000000001/test-complete': { body: { data: paid } } })
    renderApp(path)
    await user.click(await screen.findByRole('button', { name: 'Complete test payment' }))
    expect(await screen.findByText('Test payment completed. No money was taken.')).toBeInTheDocument()
    const call = s.calls.find((c) => c.path.endsWith('/test-complete'))!
    expect(call.body).toEqual({ outcome: 'success' })
    expect(screen.queryByRole('button', { name: 'Complete test payment' })).toBeNull()
    expect(screen.getAllByText('Test').length).toBeGreaterThan(0)
  })

  it('is never rendered for manual payments', async () => {
    server(ORDER)
    renderApp(path)
    await screen.findByRole('heading', { level: 1, name: 'Order ORD-7K3M9QXA' })
    expect(screen.queryByRole('button', { name: /test payment/i })).toBeNull()
    expect(screen.queryByText('Test mode')).toBeNull()
  })

  it('is hidden in a production build even if a payload says is_test (and test methods are dropped)', async () => {
    vi.stubEnv('PROD', true)
    server(testOrder)
    renderApp(path)
    await screen.findByRole('heading', { level: 1, name: 'Order ORD-7K3M9QXA' })
    expect(screen.queryByRole('button', { name: 'Complete test payment' })).toBeNull()
    expect(
      filterMethods([
        { id: 'manual', label: 'a', description: '', method: 'bank_transfer', is_test: false },
        { id: 'test', label: 'b', description: '', method: 'test', is_test: true },
      ]).map((m) => m.id),
    ).toEqual(['manual'])
  })
})

describe('useOrderPolling rules', () => {
  const pendingOrder = makeOrder()
  const paidOrder = makeOrder({ status: 'CONFIRMED', payment_status: 'PAID', payment: makePayment({ status: 'PAID', instructions: null }) })

  function setup(reply: (n: number) => { status?: number; body?: unknown } | Promise<never>) {
    let calls = 0
    const fn = mockFetch((url) => {
      if (url.pathname === `/api/v1/account/orders/${ORDER.id}`) {
        calls += 1
        return reply(calls) as { status?: number; body?: unknown }
      }
      return undefined
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const hook = renderHook(() => useOrderPolling(ORDER.id), { wrapper })
    return { fn, hook, count: () => calls, client }
  }

  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  const setVisibility = (v: 'visible' | 'hidden') =>
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    setVisibility('visible')
  })
  afterEach(() => {
    setVisibility('visible')
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  })

  it('polls with back-off 3s, 5s, 8s while PENDING/PENDING', async () => {
    const t = setup(() => ({ body: { data: pendingOrder } }))
    await advance(0)
    expect(t.count()).toBe(1) // initial load
    await advance(2900)
    expect(t.count()).toBe(1)
    await advance(200)
    expect(t.count()).toBe(2) // +3s
    await advance(4800)
    expect(t.count()).toBe(2)
    await advance(200)
    expect(t.count()).toBe(3) // +5s
    await advance(8100)
    expect(t.count()).toBe(4) // +8s
    expect(t.hook.result.current.pollState).toBe('polling')
  })

  it('does not poll at all for an order that is not PENDING/PENDING', async () => {
    const t = setup(() => ({ body: { data: paidOrder } }))
    await advance(0)
    await advance(60_000)
    expect(t.count()).toBe(1)
    expect(t.hook.result.current.pendingPair).toBe(false)
  })

  it('stops on a status change, announces it and refreshes the account queries', async () => {
    const t = setup((n) => ({ body: { data: n >= 2 ? paidOrder : pendingOrder } }))
    await advance(0)
    const spy = vi.spyOn(t.client, 'invalidateQueries')
    await advance(3100)
    expect(t.count()).toBe(2)
    expect(t.hook.result.current.order?.payment_status).toBe('PAID')
    expect(t.hook.result.current.announcement).toBe('Payment confirmed. Your package is now active.')
    expect(spy).toHaveBeenCalled()
    await advance(120_000)
    expect(t.count()).toBe(2)
  })

  it('pauses while the tab is hidden and resumes with one immediate refetch', async () => {
    const t = setup(() => ({ body: { data: pendingOrder } }))
    await advance(0)
    setVisibility('hidden')
    await advance(10_000)
    expect(t.count()).toBe(1)
    expect(t.hook.result.current.pollState).toBe('paused')
    setVisibility('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(t.count()).toBe(2)
  })

  it('does not poll while offline', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    const t = setup(() => ({ body: { data: pendingOrder } }))
    await advance(0)
    await advance(20_000)
    expect(t.count()).toBe(1)
    expect(t.hook.result.current.pollState).toBe('paused')
  })

  it('stops silently on 404 (also 401/403 share this branch)', async () => {
    const t = setup((n) =>
      n >= 2 ? { status: 404, body: { message: 'x', code: 'not_found' } } : { body: { data: pendingOrder } },
    )
    await advance(0)
    await advance(3100)
    expect(t.count()).toBe(2)
    await advance(60_000)
    expect(t.count()).toBe(2)
    expect(t.hook.result.current.pollState).toBe('stopped')
  })

  it('stops after 3 consecutive failures and says so', async () => {
    const t = setup((n) => (n >= 2 ? { status: 500, body: { message: 'x', code: 'server_error' } } : { body: { data: pendingOrder } }))
    await advance(0)
    await advance(3100) // failure 1
    await advance(5100) // failure 2
    await advance(8100) // failure 3
    expect(t.count()).toBe(4)
    expect(t.hook.result.current.pollState).toBe('failed')
    await advance(60_000)
    expect(t.count()).toBe(4)
  })

  it('stops at the 2 minute cap', async () => {
    const t = setup(() => ({ body: { data: pendingOrder } }))
    await advance(0)
    await advance(POLL_CAP_MS + 31_000)
    expect(t.hook.result.current.pollState).toBe('capped')
    const settled = t.count()
    await advance(120_000)
    expect(t.count()).toBe(settled)
  })

  it('"Check status" does an immediate refetch and reports an unchanged status', async () => {
    const t = setup(() => ({ body: { data: pendingOrder } }))
    await advance(0)
    await act(async () => {
      await t.hook.result.current.checkNow()
    })
    expect(t.count()).toBe(2)
    expect(t.hook.result.current.announcement).toBe('Status unchanged.')
  })
})
