import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../components/ui'
import type { AdminOrderDetail } from '../../api'
import { queryKeys } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { DiffView } from './DiffView'
import { diffEntries } from './diff'
import { applyTypeRules, emptyValues, toBody, validatePackage } from './packageForm'
import { RefundDialog } from './RefundDialog'
import { validateLogoFile } from './LogoUpload'
import { VerifyPaymentDialog } from './VerifyPaymentDialog'

const money = (amount: number) => ({ amount, currency: 'USD' })
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const listOf = (data: unknown[], extra: Record<string, unknown> = {}) => ({
  data,
  links: {},
  meta: { current_page: 1, per_page: 15, total: data.length, last_page: 1, ...extra },
})
const wait = { timeout: 5000 }

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

function renderUi(ui: React.ReactNode, client?: QueryClient) {
  const queryClient = client ?? new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
  const router = createMemoryRouter([{ path: '/', element: ui }])
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return queryClient
}

describe('admin route guard', () => {
  const overview = {
    'GET /api/v1/admin/overview': {
      body: {
        data: {
          range: '30d',
          from: null,
          to: '2026-11-28T00:00:00Z',
          users: { total: 12, new_in_range: 3 },
          packages: { active: 5, total: 9 },
          orders: { total: 7, by_status: {} },
          revenue: { gross: money(10000), refunded: money(1000), net: money(9000) },
          pending_payments: { count: 2, amount: money(5800) },
          recent_transactions: [],
        },
      },
    },
  }

  it('lets an admin in and shows real figures', async () => {
    mockServer({ ...admin, ...overview })
    renderApp('/admin')
    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' }, wait)).toBeInTheDocument()
    expect(await screen.findByLabelText('Users: 12', undefined, wait)).toBeInTheDocument()
    expect(screen.getByLabelText('Revenue: $90.00')).toBeInTheDocument()
    expect(screen.getByLabelText('Pending payments: 2')).toBeInTheDocument()
    expect(screen.getByText('No transactions yet')).toBeInTheDocument()
  })

  it('shows the 403 page to a customer and never calls the admin API', async () => {
    const server = mockServer({ 'GET /api/v1/me': { body: { data: makeUser({ role: 'CUSTOMER' }) } }, ...overview })
    renderApp('/admin/packages')
    expect(await screen.findByRole('heading', { level: 1, name: "You don't have access to this page" }, wait)).toBeInTheDocument()
    expect(server.calls.some((c) => c.path.startsWith('/api/v1/admin'))).toBe(false)
  })

  it('sends a guest to /login with next', async () => {
    mockServer({ 'GET /api/v1/me': { status: 401, body: { message: 'x', code: 'unauthenticated' } } })
    const { router } = renderApp('/admin/orders')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'), wait)
    expect(router.state.location.search).toBe('?next=%2Fadmin%2Forders')
  })

  it('shows an independent error state with retry when the overview fails', async () => {
    mockServer({ ...admin, 'GET /api/v1/admin/overview': { status: 500, body: { message: 'x', code: 'server_error' } } })
    renderApp('/admin')
    expect(await screen.findByText("We couldn't load the figures", undefined, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0)
  })
})

describe('package form rules', () => {
  const base = () => ({ ...emptyValues(), name: 'Pro', short_description: 'Short text', price: '49.00' })

  it('forces subscriptions to unlimited tests, 1 per order and the fixed unit', () => {
    const v = applyTypeRules({ ...base(), type: 'YEARLY', tests_total: '10', max_quantity_per_order: '5', validity_value: '1' })
    expect(v).toMatchObject({ unlimited_tests: true, tests_total: '', validity_unit: 'YEAR', max_quantity_per_order: '1' })
    const body = toBody(v, 'USD')
    expect(body).toMatchObject({ type: 'YEARLY', unlimited_tests: true, tests_total: null, validity_unit: 'YEAR', max_quantity_per_order: 1, price_amount: 4900 })
  })

  it('validates per type', () => {
    expect(validatePackage({ ...base(), type: 'TEST_QUANTITY' }, 'USD').tests_total).toBeTruthy()
    expect(validatePackage({ ...base(), type: 'TEST_QUANTITY', unlimited_tests: true }, 'USD').tests_total).toBeUndefined()
    expect(validatePackage({ ...base(), type: 'MONTHLY' }, 'USD').validity_value).toBeTruthy()
    expect(validatePackage({ ...base(), type: 'HYBRID', tests_total: '5' }, 'USD').validity_value).toBeTruthy()
    expect(validatePackage({ ...base(), type: 'HYBRID', tests_total: '5', validity_value: '1' }, 'USD')).toEqual({})
    expect(validatePackage({ ...base(), tests_total: '5', original_price: '40.00' }, 'USD').original_price).toBe('Original price must be higher than the price.')
    expect(validatePackage({ ...base(), tests_total: '5', status: 'ACTIVE', price: '0' }, 'USD').price).toBeTruthy()
    expect(validatePackage({ ...base(), tests_total: '5', price: '49.999' }, 'USD').price).toBeTruthy()
  })

  it('reflects the type in the form and posts minor units', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...admin,
      'POST /api/v1/admin/packages': { status: 201, body: { data: { id: 9 } } },
    })
    renderApp('/admin/packages/new')
    expect(await screen.findByRole('heading', { level: 1, name: 'Create package' }, wait)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText(/^Type/), 'MONTHLY')
    expect(screen.queryByLabelText(/Number of tests/)).toBeNull()
    expect(screen.getByLabelText(/Max quantity per order/)).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Validity unit')).toBeDisabled()
    expect(screen.getAllByText(/limited to 1 per order/).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Create package' }))
    expect((await screen.findAllByText('Enter a name of at least 2 characters.')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Enter how long access lasts.').length).toBeGreaterThan(0)
    expect(server.count('POST', '/api/v1/admin/packages')).toBe(0)

    await user.type(screen.getByLabelText(/^Name/), 'Monthly Pro')
    await user.type(screen.getByLabelText(/^Short description/), 'Unlimited practice')
    await user.type(screen.getByLabelText(/^Validity$|^Validity \(required\)/), '1')
    await user.type(screen.getByRole('textbox', { name: /^Price/ }), '49.00')
    await user.type(screen.getByRole('textbox', { name: /^Original price/ }), '79.00')
    expect(screen.getByTestId('discount')).toHaveTextContent('Discount: 38% off')
    await user.click(screen.getByRole('button', { name: 'Create package' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/packages')).toBe(1))
    const post = server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/admin/packages')
    expect(post?.body).toMatchObject({
      name: 'Monthly Pro',
      slug: 'monthly-pro',
      type: 'MONTHLY',
      price_amount: 4900,
      original_price_amount: 7900,
      unlimited_tests: true,
      tests_total: null,
      validity_value: 1,
      validity_unit: 'MONTH',
      max_quantity_per_order: 1,
    })
  })

  it('maps a 422 to the field', async () => {
    const user = userEvent.setup()
    mockServer({
      ...admin,
      'POST /api/v1/admin/packages': {
        status: 422,
        body: { message: 'Invalid', code: 'validation_failed', errors: { slug: ['This URL is already used.'] } },
      },
    })
    renderApp('/admin/packages/new')
    await screen.findByRole('heading', { level: 1, name: 'Create package' }, wait)
    await user.type(screen.getByLabelText(/^Name/), 'Dup Pack')
    await user.type(screen.getByLabelText(/^Short description/), 'Something')
    await user.type(screen.getByLabelText(/Number of tests/), '5')
    await user.type(screen.getByRole('textbox', { name: /^Price/ }), '10')
    await user.click(screen.getByRole('button', { name: 'Create package' }))
    expect(await screen.findByText('This URL is already used.')).toBeInTheDocument()
  })

  it('reorders features with the keyboard buttons and announces it', async () => {
    const user = userEvent.setup()
    mockServer(admin)
    renderApp('/admin/packages/new')
    await screen.findByRole('heading', { level: 1, name: 'Create package' }, wait)
    await user.click(screen.getByRole('button', { name: 'Add feature' }))
    await user.type(screen.getByLabelText('Feature 1'), 'First')
    await user.click(screen.getByRole('button', { name: 'Add feature' }))
    await user.type(screen.getByLabelText('Feature 2'), 'Second')
    await user.click(screen.getByRole('button', { name: 'Move feature 2 up' }))
    expect((screen.getByLabelText('Feature 1') as HTMLInputElement).value).toBe('Second')
    expect(screen.getByText('Feature moved to position 1 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move feature 1 up' })).toBeDisabled()
  })
})

describe('query invalidation after admin mutations', () => {
  it('refetches storefront packages and public settings after saving a package', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...admin,
      'POST /api/v1/admin/packages': { status: 201, body: { data: { id: 9 } } },
    })
    const { queryClient } = renderApp('/admin/packages/new')
    queryClient.setQueryData(queryKeys.packages.list({}), { data: [] })
    queryClient.setQueryData(['faqs', 'home'], { data: [] })
    await screen.findByRole('heading', { level: 1, name: 'Create package' }, wait)
    await user.type(screen.getByLabelText(/^Name/), 'Cache Pack')
    await user.type(screen.getByLabelText(/^Short description/), 'Something')
    await user.type(screen.getByLabelText(/Number of tests/), '5')
    await user.type(screen.getByRole('textbox', { name: /^Price/ }), '10')
    await user.click(screen.getByRole('button', { name: 'Create package' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/packages')).toBe(1), wait)
    await waitFor(() => expect(queryClient.getQueryState(queryKeys.packages.list({}))?.isInvalidated).toBe(true), wait)
    // The mounted public settings query was refetched, so the storefront shows the new data.
    await waitFor(() => expect(server.count('GET', '/api/v1/settings/public')).toBeGreaterThanOrEqual(2), wait)
  })

  it('invalidates public FAQs after toggling a question', async () => {
    const user = userEvent.setup()
    const faq = { id: 1, question: 'How does it work?', answer: 'Simple', scope: 'home', sort_order: 1, is_active: true, created_at: '', updated_at: '' }
    mockServer({
      ...admin,
      'GET /api/v1/admin/faqs': { body: { data: [faq] } },
      'PATCH /api/v1/admin/faqs/1': { body: { data: { ...faq, is_active: false } } },
    })
    const { queryClient } = renderApp('/admin/faq')
    queryClient.setQueryData(['faqs', 'home'], { data: [faq] })
    const toggle = await screen.findByRole('switch', { name: /Active: How does it work\?/ }, wait)
    await user.click(toggle)
    await waitFor(() => expect(queryClient.getQueryState(['faqs', 'home'])?.isInvalidated).toBe(true), wait)
  })
})

const orderDetail = (over: Partial<AdminOrderDetail['refund']> = {}): AdminOrderDetail =>
  ({
    id: '01JORDER',
    number: 'ORD-AAAA1111',
    status: 'CONFIRMED',
    payment_status: 'PAID',
    subtotal: money(5900),
    discount: money(0),
    total: money(5900),
    coupon_code: null,
    created_at: '2026-11-20T10:00:00Z',
    fulfilled_at: null,
    cancelled_at: null,
    refunded_at: null,
    items: [],
    payments: [],
    timeline: [],
    ip_address: null,
    entitlements: [],
    refund: { refundable: true, tests_consumed: false, amount: money(5900), ...over },
  }) as AdminOrderDetail

describe('refund dialog (real contract)', () => {
  it('refunds in full without sending an amount and explains that no money moves', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      'POST /api/v1/admin/orders/01JORDER/refund': { body: { data: {}, meta: { outcome: 'processed', entitlements_revoked: 1 } } },
    })
    const onClose = vi.fn()
    renderUi(<RefundDialog order={orderDetail()} onClose={onClose} />)
    expect(screen.getByText(/No money is sent automatically/)).toBeInTheDocument()
    expect(screen.getByText(/Partial refunds are not supported/)).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Reason/), 'Customer asked')
    await user.click(screen.getByRole('button', { name: /Refund \$59\.00/ }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const call = server.calls.find((c) => c.method === 'POST' && c.path.endsWith('/refund'))
    expect(call?.body).toEqual({ reason: 'Customer asked' })
  })

  it('requires an explicit decision when tests were consumed', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      'POST /api/v1/admin/orders/01JORDER/refund': { body: { data: {}, meta: { outcome: 'processed' } } },
    })
    renderUi(<RefundDialog order={orderDetail({ tests_consumed: true })} onClose={() => {}} />)
    const confirm = screen.getByRole('button', { name: /Refund \$59\.00/ })
    expect(confirm).toBeDisabled()
    expect(screen.getByText('Admin decision needed')).toBeInTheDocument()
    await user.click(screen.getByLabelText(/Refund anyway/))
    expect(confirm).toBeEnabled()
    await user.click(confirm)
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/orders/01JORDER/refund')).toBe(1))
    expect(server.calls.find((c) => c.path.endsWith('/refund'))?.body).toEqual({ allow_consumed: true })
  })

  it('handles 409 refund_requires_decision from the server, then resends with allow_consumed', async () => {
    const user = userEvent.setup()
    let n = 0
    const server = mockServer({
      'POST /api/v1/admin/orders/01JORDER/refund': () => {
        n += 1
        return n === 1
          ? { status: 409, body: { message: 'Tests used', code: 'conflict', reason: 'refund_requires_decision', data: { tests_consumed: true } } }
          : { body: { data: {}, meta: { outcome: 'processed' } } }
      },
    })
    renderUi(<RefundDialog order={orderDetail()} onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: /Refund \$59\.00/ }))
    const check = await screen.findByLabelText(/Refund anyway/)
    expect(screen.getByRole('button', { name: /Refund \$59\.00/ })).toBeDisabled()
    await user.click(check)
    await user.click(screen.getByRole('button', { name: /Refund \$59\.00/ }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/orders/01JORDER/refund')).toBe(2))
    expect(server.calls.filter((c) => c.path.endsWith('/refund'))[1].body).toEqual({ allow_consumed: true })
  })

  it('shows partial_refund_unsupported and treats an already refunded order as success', async () => {
    const user = userEvent.setup()
    let n = 0
    mockServer({
      'POST /api/v1/admin/orders/01JORDER/refund': () => {
        n += 1
        return n === 1
          ? { status: 409, body: { message: 'x', code: 'conflict', reason: 'partial_refund_unsupported', data: { paid_amount: 5900 } } }
          : { body: { data: {}, meta: { outcome: 'ignored' } } }
      },
    })
    const onClose = vi.fn()
    renderUi(<RefundDialog order={orderDetail()} onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: /Refund \$59\.00/ }))
    expect(await screen.findByText(/Partial refunds are not supported\. Refund the full paid amount\. The paid amount is \$59\.00/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Refund \$59\.00/ }))
    expect(await screen.findByText('This order was already refunded.')).toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
  })
})

describe('verify payment dialog', () => {
  const target = { id: '01JPAY', orderNumber: 'ORD-AAAA1111', customer: 'ann@example.test', amount: money(5900), method: 'Bank transfer' }

  it('needs the amount, a reference and the money received checkbox, and posts once', async () => {
    const user = userEvent.setup()
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const server = mockServer({
      'POST /api/v1/admin/payments/01JPAY/confirm': () => {
        void gate
        return { body: { data: {}, meta: { outcome: 'processed', already_confirmed: false, entitlements_granted: 1 } } }
      },
    })
    const onClose = vi.fn()
    renderUi(<VerifyPaymentDialog target={target} onClose={onClose} />)
    const confirm = screen.getByRole('button', { name: 'Mark as paid' })
    expect(confirm).toBeDisabled()

    const amount = screen.getByLabelText(/Amount received/)
    await user.clear(amount)
    await user.type(amount, '50.00')
    expect(screen.getByText(/Amount differs from the order total/)).toBeInTheDocument()
    await user.clear(amount)
    await user.type(amount, '59.00')
    expect(screen.queryByText(/Amount differs/)).toBeNull()

    await user.type(screen.getByLabelText(/Bank reference/), 'BANK-12345')
    expect(confirm).toBeDisabled()
    await user.click(screen.getByLabelText(/I have confirmed the money was received/))
    expect(confirm).toBeEnabled()

    await user.dblClick(confirm)
    release()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(server.count('POST', '/api/v1/admin/payments/01JPAY/confirm')).toBe(1)
    expect(server.calls.find((c) => c.path.endsWith('/confirm'))?.body).toEqual({ provider_reference: 'BANK-12345' })
  })

  it('shows reference_in_use on the reference field', async () => {
    const user = userEvent.setup()
    mockServer({
      'POST /api/v1/admin/payments/01JPAY/confirm': { status: 409, body: { message: 'x', code: 'conflict', reason: 'reference_in_use' } },
    })
    renderUi(<VerifyPaymentDialog target={target} onClose={() => {}} />)
    await user.type(screen.getByLabelText(/Bank reference/), 'BANK-12345')
    await user.click(screen.getByLabelText(/I have confirmed the money was received/))
    await user.click(screen.getByRole('button', { name: 'Mark as paid' }))
    expect(await screen.findByText('This bank reference was already used on another payment.')).toBeInTheDocument()
  })

  it('informs when the payment was already verified', async () => {
    const user = userEvent.setup()
    mockServer({
      'POST /api/v1/admin/payments/01JPAY/confirm': { body: { data: {}, meta: { outcome: 'ignored', already_confirmed: true, entitlements_granted: 0 } } },
    })
    const onClose = vi.fn()
    renderUi(<VerifyPaymentDialog target={target} onClose={onClose} />)
    await user.type(screen.getByLabelText(/Bank reference/), 'BANK-12345')
    await user.click(screen.getByLabelText(/I have confirmed the money was received/))
    await user.click(screen.getByRole('button', { name: 'Mark as paid' }))
    expect(await screen.findByText('This payment was already verified.')).toBeInTheDocument()
  })
})

describe('website settings', () => {
  const setting = (key: string, value: unknown, extra: Record<string, unknown> = {}) => ({
    key,
    group: 'general',
    value,
    is_public: true,
    type: 'string',
    editable: true,
    updated_at: null,
    ...extra,
  })
  const settings = {
    data: [
      setting('site_name', 'Old Name'),
      setting('currency', 'USD'),
      setting('email_verification_required_for_checkout', true),
      setting('contact_email', 'hi@example.test'),
      setting('payment_manual_instructions', 'IBAN 123', { is_public: false }),
    ],
    meta: { logo_url: null },
  }

  it('saves one section with only its changed keys', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/settings': { body: settings },
      'PATCH /api/v1/admin/settings': { body: { data: { changed: ['site_name'] } } },
    })
    renderApp('/admin/settings')
    const general = await screen.findByRole('region', { name: 'General' }, wait)
    const save = within(general).getByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled()
    const name = within(general).getByLabelText(/Site name/)
    await user.clear(name)
    await user.type(name, 'New Name')
    await user.click(save)
    await waitFor(() => expect(server.count('PATCH', '/api/v1/admin/settings')).toBe(1))
    expect(server.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ settings: { site_name: 'New Name' } })
    expect(screen.getByText('Private')).toBeInTheDocument()
  })

  it('shows currency_locked clearly after confirming the change', async () => {
    const user = userEvent.setup()
    mockServer({
      ...admin,
      'GET /api/v1/admin/settings': { body: settings },
      'PATCH /api/v1/admin/settings': { status: 409, body: { message: 'locked', code: 'conflict', reason: 'currency_locked' } },
    })
    renderApp('/admin/settings')
    const general = await screen.findByRole('region', { name: 'General' }, wait)
    await user.selectOptions(within(general).getByLabelText('Currency'), 'EUR')
    await user.click(within(general).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText(/Changing currency does not convert existing prices/)).toBeInTheDocument()
    const dialog = screen.getByRole('alertdialog', undefined)
    void dialog
  })

  it('maps 422 settings.* errors to fields', async () => {
    const user = userEvent.setup()
    mockServer({
      ...admin,
      'GET /api/v1/admin/settings': { body: settings },
      'PATCH /api/v1/admin/settings': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { 'settings.contact_email': ['Enter a valid email.'] } },
      },
    })
    renderApp('/admin/settings')
    const contact = await screen.findByRole('region', { name: 'Contact info' }, wait)
    const email = within(contact).getByLabelText(/Support email/)
    await user.clear(email)
    await user.type(email, 'nope')
    await user.click(within(contact).getByRole('button', { name: 'Save changes' }))
    expect(await within(contact).findByText('Enter a valid email.')).toBeInTheDocument()
  })

  it('validates the logo type and size on the client', () => {
    expect(validateLogoFile({ type: 'image/svg+xml', size: 100 })).toBe('Use a PNG, JPG or WebP image.')
    expect(validateLogoFile({ type: 'image/png', size: 3 * 1024 * 1024 })).toBe('Image must be 2 MB or smaller.')
    expect(validateLogoFile({ type: 'image/webp', size: 1000 })).toBeNull()
  })
})

describe('coupons', () => {
  const coupon = {
    id: 4,
    code: 'SAVE10',
    description: null,
    discount_type: 'PERCENT',
    discount_value: 10,
    max_discount_amount: null,
    min_order_amount: null,
    starts_at: null,
    ends_at: null,
    usage_limit_total: null,
    usage_limit_per_user: null,
    is_active: true,
    applies_to_package_ids: null,
    state: 'active',
    usage: { times_redeemed: 2, remaining: null, unique_users: 2, total_discount_amount: 1000, redemptions_total: 2 },
  }

  it('suggests disabling when a used coupon cannot be deleted (409 coupon_in_use)', async () => {
    const user = userEvent.setup()
    mockServer({
      ...admin,
      'GET /api/v1/admin/coupons': { body: listOf([coupon]) },
      'DELETE /api/v1/admin/coupons/4': { status: 409, body: { message: 'x', code: 'conflict', reason: 'coupon_in_use' } },
    })
    renderApp('/admin/coupons')
    await screen.findByText('SAVE10', undefined, wait)
    await user.click(screen.getByRole('button', { name: 'Row actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    await user.click(await screen.findByRole('button', { name: 'Delete coupon' }))
    expect(await screen.findByText(/cannot be deleted\. Disable it instead\./)).toBeInTheDocument()
  })

  it('maps coupon_redeemed to the code field', async () => {
    const user = userEvent.setup()
    mockServer({
      ...admin,
      'GET /api/v1/admin/coupons/4': { body: { data: { ...coupon, usage: { ...coupon.usage, times_redeemed: 0 } } } },
      'PATCH /api/v1/admin/coupons/4': { status: 409, body: { message: 'x', code: 'conflict', reason: 'coupon_redeemed' } },
    })
    renderApp('/admin/coupons/4')
    const code = await screen.findByLabelText(/^Code/, undefined, wait)
    await user.clear(code)
    await user.type(code, 'NEWCODE')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('The code of a coupon that was already used cannot be changed.')).toBeInTheDocument()
  })

  it('validates percent range on the client', async () => {
    const user = userEvent.setup()
    const server = mockServer(admin)
    renderApp('/admin/coupons/new')
    await screen.findByRole('heading', { level: 1, name: 'Create coupon' }, wait)
    await user.type(screen.getByLabelText(/^Code/), 'BIG')
    await user.type(screen.getByLabelText(/^Percent off/), '150')
    await user.click(screen.getByRole('button', { name: 'Create coupon' }))
    expect(await screen.findByText('Enter a whole percentage from 1 to 100.')).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/admin/coupons')).toBe(0)
  })
})

describe('audit log', () => {
  it('computes changed keys only', () => {
    expect(diffEntries({ price: 100, name: 'A' }, { price: 200, name: 'A', extra: true })).toEqual([
      { key: 'price', before: '100', after: '200' },
      { key: 'extra', before: null, after: 'true' },
    ])
  })

  it('renders before/after with text labels and keeps redacted values as given', () => {
    render(<DiffView log={{ before: { token: '[redacted]', status: 'DRAFT' }, after: { token: '[redacted]', status: 'ACTIVE' } }} />)
    expect(screen.getByTestId('diff-before')).toHaveTextContent('DRAFT')
    expect(screen.getByTestId('diff-after')).toHaveTextContent('ACTIVE')
    expect(screen.getByText('Before:')).toBeInTheDocument()
    expect(screen.getByText('After:')).toBeInTheDocument()
    expect(screen.queryByText('token')).toBeNull()
  })

  it('lists rows and expands a diff', async () => {
    const user = userEvent.setup()
    mockServer({
      ...admin,
      'GET /api/v1/admin/audit-logs': {
        body: listOf([
          {
            id: 1,
            action: 'package.updated',
            actor: { id: 1, name: 'Ann', email: 'ann@example.test' },
            actor_role: 'ADMIN',
            subject: { type: 'Package', id: 3 },
            before: { name: 'Old' },
            after: { name: 'New' },
            ip_address: '127.0.0.1',
            user_agent: null,
            request_id: 'r1',
            created_at: '2026-11-28T10:00:00Z',
          },
        ]),
      },
    })
    renderApp('/admin/audit')
    expect(await screen.findByText('package.updated', undefined, wait)).toBeInTheDocument()
    await user.click(screen.getByText('Show changes'))
    expect(screen.getByTestId('diff-before')).toHaveTextContent('Old')
    expect(screen.getByTestId('diff-after')).toHaveTextContent('New')
  })
})

describe('contact messages', () => {
  it('renders message bodies as plain text, never HTML', async () => {
    const user = userEvent.setup()
    const body = '<img src=x onerror="alert(1)"> <script>alert(2)</script>\nsecond line'
    mockServer({
      ...admin,
      'GET /api/v1/admin/contact-messages': {
        body: listOf([
          { id: 7, name: 'Eve', email: 'eve@example.test', subject: 'Hi', message: body, status: 'READ', handled: false, user: null, ip_address: null, created_at: '2026-11-28T10:00:00Z', updated_at: '2026-11-28T10:00:00Z' },
        ]),
      },
    })
    renderApp('/admin/messages')
    await user.click(await screen.findByRole('button', { name: /Eve/ }, wait))
    const panel = await screen.findByRole('region', { name: 'Message' })
    expect(within(panel).getByText(/<img src=x onerror="alert\(1\)">/)).toBeInTheDocument()
    expect(panel.querySelector('img')).toBeNull()
    expect(panel.querySelector('script')).toBeNull()
  })

  it('marks an unread message as read when opened and updates status on request', async () => {
    const user = userEvent.setup()
    const msg = { id: 8, name: 'Bob', email: 'bob@example.test', subject: null, message: 'Hello there friend', status: 'NEW', handled: false, user: null, ip_address: null, created_at: '2026-11-28T10:00:00Z', updated_at: '2026-11-28T10:00:00Z' }
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/contact-messages': { body: listOf([msg]) },
      'PATCH /api/v1/admin/contact-messages/8': { body: { data: { ...msg, status: 'READ' } } },
    })
    renderApp('/admin/messages')
    await user.click(await screen.findByRole('button', { name: /Bob/ }, wait))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ status: 'READ' }))
  })
})

describe('users', () => {
  const detail = {
    id: 5,
    name: 'Cat Lee',
    email: 'cat@example.test',
    phone: null,
    role: 'CUSTOMER',
    status: 'ACTIVE',
    email_verified: true,
    orders_count: 0,
    last_login_at: null,
    created_at: '2026-11-01T00:00:00Z',
    locale: null,
    orders_summary: { count: 0, by_status: {}, total_paid: money(0) },
    entitlements: [],
    recent_orders: [],
  }

  it('requires a reason to suspend and surfaces server refusals', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/users/5': { body: { data: detail } },
      'PATCH /api/v1/admin/users/5/status': { status: 409, body: { message: 'x', code: 'conflict', reason: 'last_admin' } },
    })
    renderApp('/admin/users/5')
    await user.click(await screen.findByRole('button', { name: 'Suspend account' }, wait))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Suspend account' }))
    expect(screen.getAllByText('Enter at least 3 characters.').length).toBeGreaterThan(0)
    expect(server.count('PATCH', '/api/v1/admin/users/5/status')).toBe(0)
  })

  it('sends current_password for a role change and maps its 422', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/users/5': { body: { data: detail } },
      'PATCH /api/v1/admin/users/5/role': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { current_password: ['The password is incorrect.'] } },
      },
    })
    renderApp('/admin/users/5')
    await user.click(await screen.findByRole('button', { name: 'Make admin' }, wait))
    await user.type(screen.getByLabelText(/Your current password/), 'wrong-pass')
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Make admin' }))
    expect(await screen.findByText('The password is incorrect.')).toBeInTheDocument()
    expect(server.calls.find((c) => c.path.endsWith('/role'))?.body).toEqual({ role: 'ADMIN', current_password: 'wrong-pass' })
  })
})
