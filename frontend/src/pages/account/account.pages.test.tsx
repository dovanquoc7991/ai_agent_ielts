import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyList, makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../../features/auth/throttle'

const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const money = (amount: number) => ({ amount, currency: 'USD' })

const order = (over: Record<string, unknown> = {}) => ({
  id: '01JORDER0000000000000000A1',
  status: 'PENDING',
  payment_status: 'PENDING',
  subtotal: money(5900),
  discount: money(0),
  total: money(5900),
  coupon_code: null,
  created_at: '2026-11-20T10:00:00+00:00',
  fulfilled_at: null,
  cancelled_at: null,
  items: [
    {
      package_name: '20 Tests Pack',
      package_type: 'TEST_QUANTITY',
      quantity: 1,
      unit_price: money(5900),
      original_unit_price: null,
      line_total: money(5900),
      tests_total: 20,
      unlimited_tests: false,
      validity: { value: 1, unit: 'MONTH' },
    },
  ],
  ...over,
})

const payment = (over: Record<string, unknown> = {}) => ({
  id: '01JPAY00000000000000000001',
  order_id: '01JORDER0000000000000000A1',
  provider: 'manual',
  method: 'bank_transfer',
  status: 'PENDING',
  amount: money(5900),
  is_test: false,
  paid_at: null,
  created_at: '2026-11-20T10:05:00+00:00',
  ...over,
})

const list = (data: unknown[], meta: Record<string, unknown> = {}) => ({
  data,
  links: {},
  meta: { current_page: 1, per_page: 15, total: data.length, last_page: 1, ...meta },
})

const entitlement = (over: Record<string, unknown> = {}) => ({
  id: 1,
  package_name: '20 Tests Pack',
  package_slug: 'sample-20-tests',
  kind: 'TEST_CREDITS',
  source: 'PURCHASE',
  state: 'ACTIVE',
  tests_total: 20,
  tests_used: 4,
  tests_remaining: 16,
  unlimited_tests: false,
  starts_at: '2026-11-01T00:00:00+00:00',
  expires_at: null,
  ...over,
})

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
})

describe('Overview', () => {
  const emptyOverview = {
    active_packages_count: 0,
    active_package: null,
    tests_remaining: { limited: 0, has_unlimited: false },
    nearest_expiry: null,
    total_orders: 0,
    recent_transactions: [],
  }

  it('shows honest empty states when nothing exists yet', async () => {
    mockServer({ ...me, 'GET /api/v1/account/overview': { body: { data: emptyOverview } } })
    renderApp('/dashboard')
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome back, Ann' })).toBeInTheDocument()
    expect(await screen.findByText("You don't have an active package")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse packages' })).toHaveAttribute('href', '/packages')
    expect(screen.getByText('No payments yet')).toBeInTheDocument()
    expect(screen.getByText('Remaining tests')).toBeInTheDocument()
    expect(screen.getByLabelText('No data')).toHaveTextContent('--')
    expect(screen.queryByRole('link', { name: 'View all' })).toBeNull()
  })

  it('renders the active package, stats and recent transactions as returned', async () => {
    mockServer({
      ...me,
      'GET /api/v1/account/overview': {
        body: {
          data: {
            ...emptyOverview,
            active_packages_count: 2,
            active_package: entitlement({ expires_at: '2099-01-01T00:00:00+00:00' }),
            tests_remaining: { limited: 16, has_unlimited: false },
            nearest_expiry: '2099-01-01T00:00:00+00:00',
            total_orders: 3,
            recent_transactions: [payment({ status: 'PAID' })],
          },
        },
      },
    })
    renderApp('/dashboard')
    expect(await screen.findByRole('heading', { level: 2, name: '20 Tests Pack' })).toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Remaining tests' })).toHaveAttribute('aria-valuetext', '16 of 20 tests left')
    expect(screen.getByText('+1 more active packages')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/dashboard/payments')
    const table = screen.getByRole('table', { name: 'Recent transactions' })
    expect(within(table).getByText('$59.00')).toBeInTheDocument()
    expect(within(table).getByText('Paid')).toBeInTheDocument()
  })

  it('shows an inline error with retry', async () => {
    let calls = 0
    mockServer({
      ...me,
      'GET /api/v1/account/overview': () => {
        calls += 1
        return calls < 2 ? { status: 500, body: { message: 'x', code: 'server_error' } } : { body: { data: emptyOverview } }
      },
    })
    renderApp('/dashboard')
    expect(await screen.findByText("We couldn't load your overview")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText("You don't have an active package")).toBeInTheDocument()
  })
})

describe('My packages', () => {
  it('shows Active and Expired tabs with counts, a Queued chip and the Meter', async () => {
    mockServer({
      ...me,
      'GET /api/v1/account/packages': (url) => {
        const status = url.searchParams.get('status')
        if (status === 'expired') {
          return {
            body: list([
              entitlement({ id: 9, package_name: 'Old Pack', state: 'EXHAUSTED', tests_remaining: 0, tests_used: 20, expires_at: '2026-01-01T00:00:00+00:00' }),
            ]),
          }
        }
        return {
          body: list([
            entitlement({ id: 1, tests_remaining: 3, tests_used: 17 }),
            entitlement({ id: 2, package_name: 'Monthly Plan', state: 'SCHEDULED', unlimited_tests: true, tests_total: null, tests_remaining: null, starts_at: null }),
          ]),
        }
      },
    })
    const { router } = renderApp('/dashboard/packages')
    expect(await screen.findByRole('tab', { name: 'Active (2)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Expired (1)' })).toBeInTheDocument()
    expect(await screen.findByText('3 of 20 tests left (running low)')).toBeInTheDocument()
    expect(screen.getByText('Queued')).toBeInTheDocument()
    expect(screen.getByText('Unlimited tests')).toBeInTheDocument()
    expect(screen.getByText('Starts when your current package ends')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Expired (1)' }))
    expect(router.state.location.search).toBe('?tab=expired')
    expect(await screen.findByRole('heading', { level: 2, name: 'Old Pack' })).toBeInTheDocument()
    expect(screen.getByText('No tests left', { selector: 'p' })).toBeInTheDocument()
  })

  it('supports arrow-key navigation between tabs and honest empty states', async () => {
    mockServer({ ...me, 'GET /api/v1/account/packages': { body: list([]) } })
    renderApp('/dashboard/packages')
    const active = await screen.findByRole('tab', { name: 'Active (0)' })
    expect(await screen.findByText("You don't have an active package")).toBeInTheDocument()
    active.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Expired (0)' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('No expired packages')).toBeInTheDocument()
    await userEvent.keyboard('{ArrowLeft}')
    expect(screen.getByRole('tab', { name: 'Active (0)' })).toHaveAttribute('aria-selected', 'true')
  })

  it('starts on the expired tab from the URL', async () => {
    mockServer({ ...me, 'GET /api/v1/account/packages': { body: list([]) } })
    renderApp('/dashboard/packages?tab=expired')
    expect(await screen.findByRole('tab', { name: /Expired/, selected: true })).toBeInTheDocument()
  })
})

describe('Orders', () => {
  it('shows the empty state and hides the filters when the account has no orders', async () => {
    mockServer({ ...me, 'GET /api/v1/account/orders': { body: emptyList() } })
    renderApp('/dashboard/orders')
    expect(await screen.findByText('No orders yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Explore packages' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('search')).toBeNull()
  })

  it('renders a table with formatted data and URL-synced filters', async () => {
    mockServer({
      ...me,
      'GET /api/v1/account/orders': (url) =>
        url.searchParams.get('status') === 'CANCELLED'
          ? { body: list([]) }
          : {
              body: list([
                order(),
                order({
                  id: '01JORDER0000000000000000B2',
                  status: 'FULFILLED',
                  payment_status: 'PAID',
                  total: money(12900),
                  items: [order().items[0], { ...order().items[0], package_name: 'Yearly Plan' }],
                }),
              ]),
            },
    })
    const { router } = renderApp('/dashboard/orders')
    await screen.findByText('01JORDER0000000000000000A1')
    const table = screen.getByRole('table', { name: 'Order history' })
    expect(within(table).getByText('01JORDER0000000000000000A1')).toBeInTheDocument()
    expect(within(table).getByText('$129.00')).toBeInTheDocument()
    expect(within(table).getByText('20 Tests Pack, +1 more')).toBeInTheDocument()
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Order ID',
      'Package',
      'Date',
      'Amount',
      'Payment',
      'Order status',
    ])

    await userEvent.selectOptions(screen.getByLabelText('Payment status'), 'PAID')
    expect(router.state.location.search).toBe('?payment_status=PAID')
    await waitFor(() => expect(within(table).queryByText('01JORDER0000000000000000A1')).toBeNull())
    expect(within(table).getByText('01JORDER0000000000000000B2')).toBeInTheDocument()
    expect(screen.getByText('1 results')).toBeInTheDocument()

    // Order status is filtered by the API (?status=), not on the page.
    await userEvent.selectOptions(screen.getByLabelText('Order status'), 'CANCELLED')
    expect(router.state.location.search).toBe('?payment_status=PAID&status=CANCELLED')
    expect(await screen.findByText('No orders match your filters')).toBeInTheDocument()
    // One in the filter bar and one in the empty state.
    const clear = screen.getAllByRole('button', { name: 'Clear filters' })
    expect(clear).toHaveLength(2)
    await userEvent.click(clear[0])
    expect(router.state.location.search).toBe('')
    expect(await screen.findByText('01JORDER0000000000000000A1')).toBeInTheDocument()
  })

  it('reads filters from the URL', async () => {
    mockServer({ ...me, 'GET /api/v1/account/orders': { body: list([order()]) } })
    renderApp('/dashboard/orders?payment_status=PENDING&q=a1')
    expect(await screen.findByText('01JORDER0000000000000000A1')).toBeInTheDocument()
    expect(screen.getByLabelText('Payment status')).toHaveValue('PENDING')
    expect(screen.getByLabelText('Search by order ID')).toHaveValue('a1')
  })

  it('renders cards instead of a table on mobile', async () => {
    setViewport(375)
    mockServer({ ...me, 'GET /api/v1/account/orders': { body: list([order()]) } })
    renderApp('/dashboard/orders')
    const cards = await screen.findByRole('list', { name: 'Order history' })
    expect(within(cards).getByText('01JORDER0000000000000000A1')).toBeInTheDocument()
    expect(within(cards).getByText('Payment status')).toBeInTheDocument()
    expect(within(cards).getByText('$59.00')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('paginates through the API page parameter', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/account/orders': (url) =>
        url.searchParams.get('page') === '2'
          ? { body: list([order({ id: '01JORDER0000000000000000C3' })], { current_page: 2, total: 16, last_page: 2 }) }
          : { body: list([order()], { total: 16, last_page: 2 }) },
    })
    const { router } = renderApp('/dashboard/orders')
    await screen.findByText('01JORDER0000000000000000A1')
    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }))
    expect(await screen.findByText('01JORDER0000000000000000C3')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?page=2')
    expect(server.calls.some((c) => c.path.includes('page=2'))).toBe(true)
  })

  it('shows an error state and retries', async () => {
    let calls = 0
    mockServer({
      ...me,
      'GET /api/v1/account/orders': () => {
        calls += 1
        return calls < 2 ? { status: 500, body: { message: 'x', code: 'server_error' } } : { body: emptyList() }
      },
    })
    renderApp('/dashboard/orders')
    const retry = await screen.findByRole('button', { name: 'Try again' })
    await userEvent.click(retry)
    expect(await screen.findByText('No orders yet')).toBeInTheDocument()
  })
})

describe('Payments', () => {
  it('shows the empty state', async () => {
    mockServer({ ...me, 'GET /api/v1/account/payments': { body: emptyList() } })
    renderApp('/dashboard/payments')
    expect(await screen.findByText('No payments yet')).toBeInTheDocument()
    expect(screen.queryByRole('search')).toBeNull()
  })

  it('labels methods, flags test payments and notes pending bank transfers', async () => {
    mockServer({
      ...me,
      'GET /api/v1/account/payments': {
        body: list([
          payment(),
          payment({ id: '01JPAY00000000000000000002', provider: 'test', method: 'card', status: 'PAID', is_test: true }),
        ]),
      },
    })
    renderApp('/dashboard/payments')
    await screen.findByRole('table', { name: 'Payment history' })
    await screen.findByLabelText('Payment method')
    const table = screen.getByRole('table', { name: 'Payment history' })
    expect(within(table).getByText('Bank transfer')).toBeInTheDocument()
    expect(within(table).getByText('Test payment')).toBeInTheDocument()
    expect(within(table).getByText('Test')).toBeInTheDocument()
    expect(within(table).getByText('Paid')).toBeInTheDocument()
    expect(screen.getByText('Bank transfer payments stay pending until we confirm them.')).toBeInTheDocument()
    // Method filter appears because the data holds more than one method.
    expect(screen.getByLabelText('Payment method')).toBeInTheDocument()
  })

  it('renders cards on mobile with the order id', async () => {
    setViewport(375)
    mockServer({ ...me, 'GET /api/v1/account/payments': { body: list([payment()]) } })
    renderApp('/dashboard/payments')
    const cards = await screen.findByRole('list', { name: 'Payment history' })
    expect(within(cards).getByText('01JPAY00000000000000000001')).toBeInTheDocument()
    expect(within(cards).getByText('Method')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('Profile', () => {
  const sessionsFixture = [
    {
      id: 'a'.repeat(64),
      current: false,
      ip_address: '203.0.113.9',
      user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
      last_active_at: '2026-11-27T10:00:00+00:00',
    },
    {
      id: 'b'.repeat(64),
      current: true,
      ip_address: '127.0.0.1',
      user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      last_active_at: '2026-11-28T10:00:00+00:00',
    },
  ]

  it('renders the four cards in order', async () => {
    mockServer({ ...me, 'GET /api/v1/me/sessions': { body: { data: sessionsFixture } } })
    renderApp('/dashboard/profile')
    await screen.findByRole('heading', { level: 1, name: 'Profile' })
    const names = (await screen.findAllByRole('heading', { level: 2 })).map((h) => h.textContent)
    expect(names).toEqual(['Personal information', 'Change password', 'Account', 'Active sessions'])
    expect(screen.getByLabelText('Email')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Phone')).toHaveAttribute('autocomplete', 'tel')
    expect(screen.getByText('Verified')).toBeInTheDocument()
  })

  it('saves personal information (Save is disabled until the form changes)', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/me/sessions': { body: { data: sessionsFixture } },
      'PATCH /api/v1/me': (_u, init) => ({
        body: { data: makeUser({ name: JSON.parse(String(init?.body)).name, phone: '+1 555 0100' }) },
      }),
    })
    renderApp('/dashboard/profile')
    const save = await screen.findByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled()
    const user = userEvent.setup()
    const name = screen.getByLabelText(/Full name/)
    await user.clear(name)
    await user.type(name, 'Ann Marie Lee')
    await user.type(screen.getByLabelText('Phone'), '+1 555 0100')
    expect(save).toBeEnabled()
    await user.click(save)
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
    const call = server.calls.find((c) => c.method === 'PATCH' && c.path === '/api/v1/me')
    expect(call?.body).toEqual({ name: 'Ann Marie Lee', phone: '+1 555 0100' })
    await waitFor(() => expect(save).toBeDisabled())
    // The sidebar user panel now carries the new name.
    const panel = document.querySelector<HTMLElement>('.dash__sidebar .sidebar-user')!
    expect(await within(panel).findByText('Ann Marie Lee')).toBeInTheDocument()
  })

  it('maps a 422 to the phone field', async () => {
    mockServer({
      ...me,
      'GET /api/v1/me/sessions': { body: { data: sessionsFixture } },
      'PATCH /api/v1/me': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { phone: ['The phone format is invalid.'] } },
      },
    })
    renderApp('/dashboard/profile')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Phone'), '12345678')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('The phone format is invalid.')).toBeInTheDocument()
    expect(screen.getByLabelText('Phone')).toHaveAttribute('aria-invalid', 'true')
  })

  it('validates the new password and keeps typed values when the current password is wrong', async () => {
    mockServer({
      ...me,
      'GET /api/v1/me/sessions': { body: { data: sessionsFixture } },
      'PUT /api/v1/me/password': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { current_password: ['The password is incorrect.'] } },
      },
    })
    renderApp('/dashboard/profile')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Current password/), 'Old-password-1')
    await user.type(screen.getByLabelText(/^New password/), 'short')
    await user.type(screen.getByLabelText(/Confirm new password/), 'short')
    await user.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText('Use at least 10 characters.')).toBeInTheDocument()

    await user.clear(screen.getByLabelText(/^New password/))
    await user.type(screen.getByLabelText(/^New password/), 'Brand-New-Pass-9')
    await user.clear(screen.getByLabelText(/Confirm new password/))
    await user.type(screen.getByLabelText(/Confirm new password/), 'Brand-New-Pass-9')
    await user.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText('Your current password is incorrect.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Current password/)).toHaveValue('Old-password-1')
    expect(screen.getByLabelText(/^New password/)).toHaveValue('Brand-New-Pass-9')
  })

  it('changes the password and clears the fields on success', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/me/sessions': { body: { data: sessionsFixture } },
      'PUT /api/v1/me/password': { body: { message: 'Password updated.' } },
    })
    renderApp('/dashboard/profile')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Current password/), 'Old-password-1')
    await user.type(screen.getByLabelText(/^New password/), 'Brand-New-Pass-9')
    await user.type(screen.getByLabelText(/Confirm new password/), 'Brand-New-Pass-9')
    await user.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText('Password updated. Other devices were signed out.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Current password/)).toHaveValue('')
    expect(screen.getByLabelText(/^New password/)).toHaveValue('')
    const call = server.calls.find((c) => c.method === 'PUT')
    expect(call?.body).toEqual({
      current_password: 'Old-password-1',
      password: 'Brand-New-Pass-9',
      password_confirmation: 'Brand-New-Pass-9',
    })
  })

  it('lists sessions (this device first) and revokes one after confirming', async () => {
    let revoked = false
    const server = mockServer({
      ...me,
      'GET /api/v1/me/sessions': () => ({ body: { data: revoked ? [sessionsFixture[1]] : sessionsFixture } }),
      [`DELETE /api/v1/me/sessions/${'a'.repeat(64)}`]: () => {
        revoked = true
        return { status: 204 }
      },
    })
    renderApp('/dashboard/profile')
    await screen.findByText('Chrome on Windows')
    const items = screen.getAllByRole('listitem')
    const rows = items.filter((li) => li.classList.contains('session'))
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Chrome on Windows')).toBeInTheDocument()
    expect(within(rows[0]).getByText('This device')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Safari on iOS')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Sign out Safari on iOS' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Sign out this device?' })
    expect(within(dialog).getByText('Safari on iOS will need to log in again.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByText('Device signed out.')).toBeInTheDocument()
    expect(server.count('DELETE', `/api/v1/me/sessions/${'a'.repeat(64)}`)).toBe(1)
    await waitFor(() => expect(screen.queryByText('Safari on iOS')).toBeNull())
    expect(screen.getByText('No other active sessions.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign out other devices' })).toBeNull()
  })

  it('signs out other devices after confirming', async () => {
    let revoked = false
    const server = mockServer({
      ...me,
      'GET /api/v1/me/sessions': () => ({ body: { data: revoked ? [sessionsFixture[1]] : sessionsFixture } }),
      'DELETE /api/v1/me/sessions': () => {
        revoked = true
        return { body: { data: { revoked: 1 } } }
      },
    })
    renderApp('/dashboard/profile')
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out other devices' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Sign out other devices?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sign out other devices' }))
    expect(await screen.findByText('Other devices signed out.')).toBeInTheDocument()
    expect(server.calls.filter((c) => c.method === 'DELETE' && c.path === '/api/v1/me/sessions')).toHaveLength(1)
    expect(await screen.findByText('No other active sessions.')).toBeInTheDocument()
  })

  it('warns before leaving with unsaved changes', async () => {
    mockServer({ ...me, 'GET /api/v1/me/sessions': { body: { data: sessionsFixture } } })
    const { router } = renderApp('/dashboard/profile')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Phone'), '12345678')
    const nav = screen.getByRole('navigation', { name: 'Dashboard navigation' })
    await user.click(within(nav).getByRole('link', { name: 'Dashboard' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    expect(router.state.location.pathname).toBe('/dashboard/profile')
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
    expect(router.state.location.pathname).toBe('/dashboard/profile')
  })
})
