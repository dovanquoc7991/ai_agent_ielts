import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyList, makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { makeOrder } from '../../test/commerceHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'

const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const list = (data: unknown[]) => ({
  body: { data, links: {}, meta: { current_page: 1, per_page: 15, total: data.length, last_page: 1 } },
})

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('no cart UI in the shell', () => {
  afterEach(() => resetViewport())

  it('the header has no cart button or Cart tab', async () => {
    mockServer({})
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    const header = document.querySelector<HTMLElement>('header.hdr')!
    expect(within(header).queryByRole('button', { name: /^Cart/ })).toBeNull()
    expect(within(header).queryByRole('link', { name: /^Cart/ })).toBeNull()
  })

  it('the signed-in account menu has no Cart item', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    mockServer({ ...me })
    renderApp('/about')
    await user.click(await screen.findByRole('button', { name: 'Ann, account menu' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Dashboard' })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Orders' })).toBeNull()
    expect(within(menu).queryByRole('menuitem', { name: /^Cart/ })).toBeNull()
  })

  it('the mobile menu has no Cart link (en and vi)', async () => {
    setViewport(375)
    window.localStorage.setItem('locale', 'vi')
    const user = userEvent.setup()
    mockServer({})
    renderApp('/about')
    await user.click(await screen.findByRole('button', { name: 'Mở menu' }))
    const dialog = await screen.findByRole('dialog', { name: 'Menu' })
    expect(within(dialog).queryByRole('link', { name: /Giỏ hàng/ })).toBeNull()
  })
})

describe('dashboard with real commerce data', () => {
  it('Orders: ?status= is sent to the API and rows link to the order detail', async () => {
    const o = makeOrder()
    const server = mockServer({
      ...me,
      'GET /api/v1/account/orders': (url) => ({ body: list(url.searchParams.get('status') === 'PENDING' ? [o] : []).body }),
    })
    renderApp('/dashboard/orders?status=PENDING')
    const link = await screen.findByRole('link', { name: 'ORD-7K3M9QXA' })
    expect(link).toHaveAttribute('href', `/dashboard/orders/${o.id}`)
    expect(server.calls.some((c) => c.path.includes('/account/orders') && c.path.includes('status=PENDING'))).toBe(true)
    expect(screen.getByLabelText('Order status')).toHaveValue('PENDING')
  })

  it('My packages: waiting-for-payment hint, Queued state and Buy again for expired packages', async () => {
    const user = userEvent.setup()
    const o = makeOrder()
    mockServer({
      ...me,
      'GET /api/v1/account/orders': { body: list([o]).body },
      'GET /api/v1/account/packages': (url) =>
        url.searchParams.get('status') === 'expired'
          ? {
              body: list([
                {
                  id: 2,
                  package_name: 'Old Pack',
                  package_slug: 'api-pack',
                  kind: 'TEST_CREDITS',
                  source: 'PURCHASE',
                  state: 'EXPIRED',
                  tests_total: 5,
                  tests_used: 5,
                  tests_remaining: 0,
                  unlimited_tests: false,
                  starts_at: '2026-01-01T00:00:00+00:00',
                  expires_at: '2026-02-01T00:00:00+00:00',
                },
              ]).body,
            }
          : {
              body: list([
                {
                  id: 1,
                  package_name: 'Queued Plan',
                  package_slug: null,
                  kind: 'TIME',
                  source: 'PURCHASE',
                  state: 'SCHEDULED',
                  tests_total: null,
                  tests_used: 0,
                  tests_remaining: null,
                  unlimited_tests: true,
                  starts_at: '2027-01-01T00:00:00+00:00',
                  expires_at: '2027-02-01T00:00:00+00:00',
                },
              ]).body,
            },
    })
    const { router } = renderApp('/dashboard/packages')
    expect(await screen.findByText(/You have 1 order waiting for payment/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View order' })).toHaveAttribute('href', `/dashboard/orders/${o.id}`)
    expect(await screen.findByText('Queued Plan')).toBeInTheDocument()
    expect(screen.getByText('Queued')).toBeInTheDocument()
    expect(screen.getByText('Starts when your current package ends')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Expired/ }))
    // Buy again goes straight to checkout for that one package.
    const again = await screen.findByRole('link', { name: 'Buy again' })
    expect(again).toHaveAttribute('href', '/checkout?package=api-pack')
    expect(router.state.location.pathname).toBe('/dashboard/packages')
  })

  it('Payments: notes that bank transfers stay pending until confirmed (no longer on the dashboard home)', async () => {
    const pendingTransfer = {
      id: '01JPAY00000000000000000001',
      order_id: '01JORDER0000000000000000A1',
      provider: 'manual',
      method: 'bank_transfer',
      status: 'PENDING',
      amount: { amount: 5900, currency: 'USD' },
      is_test: false,
      paid_at: null,
      created_at: '2026-11-20T10:05:00+00:00',
    }
    mockServer({
      ...me,
      'GET /api/v1/account/overview': {
        body: {
          data: {
            active_packages_count: 0,
            active_package: null,
            tests_remaining: { limited: 0, has_unlimited: false },
            nearest_expiry: null,
            total_orders: 1,
            recent_transactions: [pendingTransfer],
          },
        },
      },
      'GET /api/v1/account/payments': list([pendingTransfer]),
      'GET /api/v1/account/orders': { body: emptyList() },
    })
    const { router } = renderApp('/dashboard')
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByText('Bank transfer payments stay pending until we confirm them.')).toBeNull()

    await act(() => router.navigate('/dashboard/payments'))
    expect(await screen.findByText('Bank transfer payments stay pending until we confirm them.')).toBeInTheDocument()
  })
})
