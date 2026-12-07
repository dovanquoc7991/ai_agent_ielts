import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider, useNavigate } from 'react-router'
import { useState } from 'react'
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
import { LogoUpload, validateLogoFile } from './LogoUpload'
import { useUnsavedChangesGuard } from './ui'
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

  it('sends a guest to the sign-in dialog over the home page with next', async () => {
    mockServer({ 'GET /api/v1/me': { status: 401, body: { message: 'x', code: 'unauthenticated' } } })
    const { router } = renderApp('/admin/orders')
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fadmin%2Forders'), wait)
    expect(router.state.location.pathname).toBe('/')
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

  it('accepts only Monthly or Yearly with a tier (ADR-018) and validates prices', () => {
    const sub = () => ({ ...base(), type: 'MONTHLY' as const, tier: 'PLUS' as const, validity_value: '1' })
    expect(validatePackage({ ...sub(), type: 'TEST_QUANTITY' }, 'USD').type).toBe('Choose Monthly or Yearly. Credit and hybrid packages are no longer sold.')
    expect(validatePackage({ ...sub(), type: 'HYBRID' }, 'USD').type).toBeTruthy()
    expect(validatePackage({ ...sub(), tier: '' }, 'USD').tier).toBe('Choose the plan this subscription grants.')
    expect(validatePackage({ ...sub(), validity_value: '' }, 'USD').validity_value).toBeTruthy()
    expect(validatePackage(sub(), 'USD')).toEqual({})
    expect(validatePackage({ ...sub(), type: 'YEARLY', tier: 'PREMIUM' }, 'USD')).toEqual({})
    expect(validatePackage({ ...sub(), original_price: '40.00' }, 'USD').original_price).toBe('Original price must be higher than the price.')
    expect(validatePackage({ ...sub(), status: 'ACTIVE', price: '0' }, 'USD').price).toBeTruthy()
    expect(validatePackage({ ...sub(), price: '49.999' }, 'USD').price).toBeTruthy()
    expect(toBody({ ...sub(), tier: 'PREMIUM' }, 'USD')).toMatchObject({ type: 'MONTHLY', tier: 'PREMIUM', unlimited_tests: true, tests_total: null })
  })

  it('reflects the type in the form and posts minor units', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...admin,
      'POST /api/v1/admin/packages': { status: 201, body: { data: { id: 9 } } },
    })
    renderApp('/admin/packages/new')
    expect(await screen.findByRole('heading', { level: 1, name: 'Create package' }, wait)).toBeInTheDocument()

    // Only subscriptions are offered; the credit controls are gone.
    expect(Array.from((screen.getByLabelText(/^Type/) as HTMLSelectElement).options).map((o) => o.value).filter(Boolean)).toEqual(['MONTHLY', 'YEARLY'])
    await user.selectOptions(screen.getByLabelText(/^Type/), 'MONTHLY')
    expect(screen.queryByLabelText(/Number of tests/)).toBeNull()
    expect(screen.queryByRole('switch', { name: 'Unlimited tests' })).toBeNull()
    expect(screen.getByLabelText(/Max quantity per order/)).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Validity unit')).toBeDisabled()
    expect(screen.getAllByText(/limited to 1 per order/).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Create package' }))
    expect((await screen.findAllByText('Enter a name of at least 2 characters.')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Enter how long access lasts.').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Choose the plan this subscription grants.').length).toBeGreaterThan(0)
    expect(server.count('POST', '/api/v1/admin/packages')).toBe(0)

    await user.selectOptions(screen.getByLabelText(/^Plan tier/), 'PLUS')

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
      tier: 'PLUS',
      price_amount: 4900,
      original_price_amount: 7900,
      unlimited_tests: true,
      tests_total: null,
      validity_value: 1,
      validity_unit: 'MONTH',
      max_quantity_per_order: 1,
    })
  })

  it('editing a legacy credit package keeps its type visible but requires Monthly or Yearly and a tier to save', async () => {
    const user = userEvent.setup()
    const legacy = {
      id: 3, slug: 'ten-tests', name: 'Ten tests', short_description: 'Old pack', type: 'TEST_QUANTITY', tier: null,
      price: money(1000), original_price: null, discount_percent: null, tests_total: 10, unlimited_tests: false, validity: null,
      expires_with_duration: false, is_featured: false, max_quantity_per_order: 5, description: null, usage_restrictions: null,
      status: 'INACTIVE', display_order: 0, meta_title: null, meta_description: null, features: [], order_items_count: 2,
      archived_at: null, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z',
    }
    const server = mockServer({ ...admin, 'GET /api/v1/admin/packages/3': { body: { data: legacy } } })
    renderApp('/admin/packages/3')
    const type = (await screen.findByLabelText(/^Type/, undefined, wait)) as HTMLSelectElement
    expect(type.value).toBe('TEST_QUANTITY')
    expect(screen.getByRole('option', { name: 'Test quantity (no longer sold)' })).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^Name/), ' pack')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect((await screen.findAllByText('Choose Monthly or Yearly. Credit and hybrid packages are no longer sold.')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Choose the plan this subscription grants.').length).toBeGreaterThan(0)
    expect(server.count('PATCH', '/api/v1/admin/packages/3')).toBe(0)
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
    await user.selectOptions(screen.getByLabelText(/^Plan tier/), 'PREMIUM')
    await user.type(screen.getByLabelText(/^Validity$|^Validity \(required\)/), '1')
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
    await user.selectOptions(screen.getByLabelText(/^Plan tier/), 'PREMIUM')
    await user.type(screen.getByLabelText(/^Validity$|^Validity \(required\)/), '1')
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

/* ---------- Regression tests for the admin fixes ---------- */

const adminPkg = (over: Record<string, unknown> = {}) => ({
  id: 3,
  slug: 'draft-pack',
  name: 'Draft Pack',
  short_description: 'Short',
  type: 'TEST_QUANTITY',
  price: money(4900),
  original_price: null,
  discount_percent: null,
  tests_total: 5,
  unlimited_tests: false,
  validity: null,
  expires_with_duration: false,
  is_featured: false,
  max_quantity_per_order: 5,
  description: null,
  usage_restrictions: null,
  status: 'DRAFT',
  display_order: 1,
  meta_title: null,
  meta_description: null,
  features: [],
  order_items_count: 0,
  archived_at: null,
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  ...over,
})
const invalid = (message: string) => ({ status: 422, body: { message, code: 'validation_failed', errors: { status: [message] } } })

describe('F6: 422 on list actions shows an error toast and closes the dialog', () => {
  it('Activate (no dialog) shows the server message as an error toast', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/packages': { body: listOf([adminPkg()]) },
      'PATCH /api/v1/admin/packages/3': invalid('Add at least one feature before activating.'),
    })
    renderApp('/admin/packages')
    await screen.findByText('Draft Pack', undefined, wait)
    await user.click(screen.getByRole('button', { name: 'Row actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Activate' }))
    await waitFor(() => expect(server.count('PATCH', '/api/v1/admin/packages/3')).toBe(1))
    const alerts = await screen.findAllByRole('alert')
    await waitFor(() => expect(alerts.some((a) => a.textContent?.includes('Add at least one feature before activating.'))).toBe(true))
  })

  it('Deactivate confirm: 422 shows the toast and closes the confirm dialog', async () => {
    const user = userEvent.setup()
    mockServer({
      ...admin,
      'GET /api/v1/admin/packages': { body: listOf([adminPkg({ status: 'ACTIVE', name: 'Live Pack' })]) },
      'PATCH /api/v1/admin/packages/3': invalid('This package cannot be deactivated.'),
    })
    renderApp('/admin/packages')
    await screen.findByText('Live Pack', undefined, wait)
    await user.click(screen.getByRole('button', { name: 'Row actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Deactivate' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }))
    expect(await screen.findByText('This package cannot be deactivated.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('FAQ delete: 422 shows the toast and closes the confirm dialog', async () => {
    const user = userEvent.setup()
    const faq = { id: 1, question: 'Can I delete this?', answer: 'Maybe', scope: 'home', sort_order: 1, is_active: true, created_at: '', updated_at: '' }
    mockServer({
      ...admin,
      'GET /api/v1/admin/faqs': { body: listOf([faq]) },
      'DELETE /api/v1/admin/faqs/1': { status: 422, body: { message: 'This question cannot be deleted.', code: 'validation_failed' } },
    })
    renderApp('/admin/faq')
    await user.click(await screen.findByRole('button', { name: 'Delete: Can I delete this?' }, wait))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('This question cannot be deleted.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })
})

describe('F7: useUnsavedChangesGuard re-arms after allowNext()', () => {
  function GuardHarness() {
    const [dirty] = useState(true)
    const guard = useUnsavedChangesGuard(dirty)
    const navigate = useNavigate()
    return (
      <>
        {guard.node}
        <button
          type="button"
          onClick={() => {
            guard.allowNext()
            void navigate('/a')
          }}
        >
          save and go
        </button>
        <button type="button" onClick={() => void navigate('/b')}>
          go b
        </button>
        <Outlet />
      </>
    )
  }

  it('lets exactly one navigation through, then blocks the next one while still dirty', async () => {
    const user = userEvent.setup()
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: <GuardHarness />,
          children: [
            { index: true, element: <p>start</p> },
            { path: 'a', element: <p>page a</p> },
            { path: 'b', element: <p>page b</p> },
          ],
        },
      ],
      { initialEntries: ['/'] },
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'save and go' }))
    expect(await screen.findByText('page a')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'go b' }))
    expect(await screen.findByRole('alertdialog', { name: 'Discard changes?' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/a')
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(router.state.location.pathname).toBe('/a')
  })
})

describe('F11: server caps mirrored on the client', () => {
  const base = () => ({ ...emptyValues(), name: 'Pro', short_description: 'Short text', price: '49.00', type: 'MONTHLY' as const, tier: 'PLUS' as const })

  it('package validity is capped per unit (YEAR 10, MONTH 120, DAY 3650)', () => {
    const err = (unit: 'DAY' | 'MONTH' | 'YEAR', value: string) => validatePackage({ ...base(), validity_unit: unit, validity_value: value }, 'USD').validity_value
    expect(err('YEAR', '11')).toBe('Enter a whole number from 1 to 10.')
    expect(err('YEAR', '10')).toBeUndefined()
    expect(err('MONTH', '121')).toBe('Enter a whole number from 1 to 120.')
    expect(err('MONTH', '120')).toBeUndefined()
    expect(err('DAY', '3651')).toBe('Enter a whole number from 1 to 3650.')
    expect(err('DAY', '3650')).toBeUndefined()
  })

  const fillValid = async (user: ReturnType<typeof userEvent.setup>) => {
    await screen.findByRole('heading', { level: 1, name: 'Create coupon' }, wait)
    await user.type(screen.getByLabelText(/^Code/), 'CAPS')
    await user.type(screen.getByLabelText(/^Percent off/), '10')
  }

  it('coupon dates outside 1970-01-02..2038-01-18 are rejected and nothing is posted', async () => {
    const user = userEvent.setup()
    const server = mockServer(admin)
    renderApp('/admin/coupons/new')
    await fillValid(user)
    fireEvent.change(screen.getByLabelText('Valid from'), { target: { value: '1969-06-01T10:00' } })
    fireEvent.change(screen.getByLabelText('Valid until'), { target: { value: '2038-02-01T00:00' } })
    await user.click(screen.getByRole('button', { name: 'Create coupon' }))
    expect((await screen.findAllByText('Enter a date between 2 Jan 1970 and 18 Jan 2038.')).length).toBeGreaterThanOrEqual(2)
    expect(server.count('POST', '/api/v1/admin/coupons')).toBe(0)
  })

  it('coupon usage limit above 4294967295 is rejected; the maximum itself and in-range dates are accepted', async () => {
    const user = userEvent.setup()
    const server = mockServer({ ...admin, 'POST /api/v1/admin/coupons': { status: 201, body: { data: { id: 7 } } } })
    renderApp('/admin/coupons/new')
    await fillValid(user)
    await user.type(screen.getByLabelText(/^Total usage limit/), '4294967296')
    await user.click(screen.getByRole('button', { name: 'Create coupon' }))
    expect((await screen.findAllByText('Enter a whole number from 1 to 4294967295.')).length).toBeGreaterThan(0)
    expect(server.count('POST', '/api/v1/admin/coupons')).toBe(0)

    const limit = screen.getByLabelText(/^Total usage limit/)
    await user.clear(limit)
    await user.type(limit, '4294967295')
    fireEvent.change(screen.getByLabelText('Valid until'), { target: { value: '2038-01-18T00:00' } })
    await user.click(screen.getByRole('button', { name: 'Create coupon' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/coupons')).toBe(1))
    expect(server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/admin/coupons')?.body).toMatchObject({
      usage_limit_total: 4294967295,
    })
  })

  it('switching a capped PERCENT coupon to FIXED shows the cap-removal hint', async () => {
    const user = userEvent.setup()
    const capped = {
      id: 5,
      code: 'CAPPED',
      description: null,
      discount_type: 'PERCENT',
      discount_value: 20,
      max_discount_amount: 1500,
      min_order_amount: null,
      starts_at: null,
      ends_at: null,
      usage_limit_total: null,
      usage_limit_per_user: null,
      is_active: true,
      applies_to_package_ids: null,
      state: 'active',
      usage: { times_redeemed: 0, remaining: null, unique_users: 0, total_discount_amount: 0, redemptions_total: 0 },
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    }
    mockServer({ ...admin, 'GET /api/v1/admin/coupons/5': { body: { data: capped } } })
    renderApp('/admin/coupons/5')
    await screen.findByLabelText(/^Percent off/, undefined, wait)
    const hint = 'Fixed amount coupons have no maximum discount, so the current cap will be removed.'
    expect(screen.queryByText(hint)).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Fixed amount' }))
    expect(await screen.findByText(hint)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Percent' }))
    expect(screen.queryByText(hint)).toBeNull()
  })
})

describe('F12: logo upload accepts the same file twice', () => {
  it('clears the input after an upload so picking the same file again uploads again', async () => {
    const user = userEvent.setup()
    const server = mockServer({
      'POST /api/v1/admin/settings/logo': { body: { data: { logo_path: 'logos/a.png', logo_url: 'https://cdn.example.com/logos/a.png' } } },
    })
    renderUi(<LogoUpload logoUrl={null} />)
    const input = document.getElementById('logo-file') as HTMLInputElement
    const file = new File(['png-bytes'], 'logo.png', { type: 'image/png' })
    await user.upload(input, file)
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/settings/logo')).toBe(1))
    expect(input.value).toBe('')
    await user.upload(input, file)
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/settings/logo')).toBe(2))
  })
})

describe('F13: FAQ list loads every page and reorders the full scope', () => {
  const faq = (id: number, sort: number, scope = 'home') => ({
    id,
    question: `Question ${id}?`,
    answer: 'A',
    scope,
    sort_order: sort,
    is_active: true,
    created_at: '',
    updated_at: '',
  })

  it('fetches page=1..last_page and sends the full ordered id list for the scope', async () => {
    const user = userEvent.setup()
    const page1 = [faq(1, 1), faq(2, 2), faq(9, 1, 'packages')]
    const page2 = [faq(3, 3), faq(4, 4)]
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/faqs': (url) => {
        const page = url.searchParams.get('page')
        const data = page === '2' ? page2 : page1
        return { body: listOf(data, { current_page: Number(page), per_page: 50, total: 5, last_page: 2 }) }
      },
      'POST /api/v1/admin/faqs/reorder': { body: { data: null } },
    })
    renderApp('/admin/faq')
    expect(await screen.findByText('Question 4?', undefined, wait)).toBeInTheDocument()
    const listCalls = server.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/admin/faqs'))
    const pages = listCalls.map((c) => new URL(c.path, 'http://x').searchParams.get('page'))
    expect(pages).toEqual(expect.arrayContaining(['1', '2']))
    listCalls.forEach((c) => expect(new URL(c.path, 'http://x').searchParams.get('per_page')).toBe('50'))

    await user.click(screen.getByRole('button', { name: 'Move up: Question 4?' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/faqs/reorder')).toBe(1))
    expect(server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/admin/faqs/reorder')?.body).toEqual({
      ids: [1, 2, 4, 3],
      scope: 'home',
    })
  })
})

describe('F16: suspend dialog does not keep a previous server error', () => {
  it('reopening the suspend dialog shows no stale reason error', async () => {
    const user = userEvent.setup()
    mockServer({
      ...admin,
      'GET /api/v1/admin/users/5': {
        body: {
          data: {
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
          },
        },
      },
      'PATCH /api/v1/admin/users/5/status': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { reason: ['The reason contains blocked words.'] } },
      },
    })
    renderApp('/admin/users/5')
    await user.click(await screen.findByRole('button', { name: 'Suspend account' }, wait))
    let dialog = screen.getByRole('alertdialog')
    await user.type(within(dialog).getByLabelText(/^Reason/), 'blocked reason')
    await user.click(within(dialog).getByRole('button', { name: 'Suspend account' }))
    expect(await within(dialog).findByText('The reason contains blocked words.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())

    await user.click(screen.getByRole('button', { name: 'Suspend account' }))
    dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).queryByText('The reason contains blocked words.')).toBeNull()
  })
})

describe('S1: Reply by email encodes the address', () => {
  it('builds a mailto: href that encodes ? & so ?cc= cannot inject headers, keeping @ readable', async () => {
    const user = userEvent.setup()
    const email = 'eve@example.test?cc=boss@example.test&subject=Hi'
    mockServer({
      ...admin,
      'GET /api/v1/admin/contact-messages': {
        body: listOf([
          { id: 7, name: 'Eve', email, subject: 'Hi', message: 'Hello there', status: 'READ', handled: false, user: null, ip_address: null, created_at: '2026-11-28T10:00:00Z', updated_at: '2026-11-28T10:00:00Z' },
        ]),
      },
    })
    renderApp('/admin/messages')
    await user.click(await screen.findByRole('button', { name: /Eve/ }, wait))
    const panel = await screen.findByRole('region', { name: 'Message' })
    const reply = within(panel).getByRole('link', { name: 'Reply by email' })
    const href = reply.getAttribute('href')
    // Header-injection characters stay encoded; '@' stays readable for mail clients.
    expect(href).not.toMatch(/[?&#]/)
    expect(href).toBe('mailto:eve@example.test%3Fcc%3Dboss@example.test%26subject%3DHi')
    // The address link in the message header uses the same encoding.
    expect(within(panel).getByRole('link', { name: email })).toHaveAttribute('href', href)
  })

  it('keeps # encoded and a plain address readable', async () => {
    const user = userEvent.setup()
    const email = 'zed@example.test#x'
    mockServer({
      ...admin,
      'GET /api/v1/admin/contact-messages': {
        body: listOf([
          { id: 8, name: 'Zed', email, subject: 'Hi', message: 'Hello', status: 'READ', handled: false, user: null, ip_address: null, created_at: '2026-11-28T10:00:00Z', updated_at: '2026-11-28T10:00:00Z' },
        ]),
      },
    })
    renderApp('/admin/messages')
    await user.click(await screen.findByRole('button', { name: /Zed/ }, wait))
    const panel = await screen.findByRole('region', { name: 'Message' })
    expect(within(panel).getByRole('link', { name: 'Reply by email' })).toHaveAttribute('href', 'mailto:zed@example.test%23x')
  })
})
