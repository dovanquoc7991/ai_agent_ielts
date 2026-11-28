export const money = (amount: number, currency = 'USD') => ({ amount, currency })

export function cartItem(over: Record<string, unknown> = {}) {
  return {
    id: 12,
    quantity: 2,
    max_quantity: 5,
    quantity_exceeded: false,
    available: true,
    package: {
      id: 1,
      slug: 'api-pack',
      name: 'API Pack',
      type: 'TEST_QUANTITY',
      tests_total: 20,
      unlimited_tests: false,
      validity: { value: 1, unit: 'MONTH' },
    },
    unit_price: money(5900),
    original_unit_price: null,
    line_total: money(11800),
    ...over,
  }
}

export function makeCart(over: Record<string, unknown> = {}) {
  const items = (over.items as unknown[] | undefined) ?? [cartItem()]
  return {
    items,
    item_count: items.length,
    currency: 'USD',
    subtotal: money(11800),
    discount: money(0),
    total: money(11800),
    coupon: null,
    coupon_removed_reason: null,
    requires_payment: true,
    has_unavailable_items: false,
    ...over,
  }
}

export const cartBody = (over: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  body: { data: makeCart(over), ...extra },
})

export const manualMethod = {
  id: 'manual',
  label: 'Bank transfer',
  description: 'Pay by bank transfer. We confirm your payment manually, then activate your access.',
  method: 'bank_transfer',
  is_test: false,
}
export const testMethod = {
  id: 'test',
  label: 'Test payment',
  description: 'For testing only. No real payment is taken.',
  method: 'test',
  is_test: true,
}

export function makePayment(over: Record<string, unknown> = {}) {
  return {
    id: '01JPAY00000000000000000001',
    provider: 'manual',
    method: 'bank_transfer',
    status: 'PENDING',
    is_test: false,
    reference: 'ORD-7K3M9QXA',
    amount: money(11800),
    paid_at: null,
    refunded_at: null,
    created_at: '2026-11-28T10:05:00+00:00',
    failure_reason: null,
    instructions: { text: 'Bank: Example Bank\nIBAN: XX00 0000', fields: [{ label: 'Account name', value: 'Example Ltd' }] },
    ...over,
  }
}

export function makeOrder(over: Record<string, unknown> = {}) {
  const payment = (over.payment as Record<string, unknown> | null | undefined) ?? makePayment()
  return {
    id: '01JORDER0000000000000000A1',
    number: 'ORD-7K3M9QXA',
    status: 'PENDING',
    payment_status: 'PENDING',
    subtotal: money(11800),
    discount: money(0),
    total: money(11800),
    coupon_code: null,
    created_at: '2026-11-28T10:00:00+00:00',
    fulfilled_at: null,
    cancelled_at: null,
    refunded_at: null,
    items: [
      {
        package_name: 'API Pack',
        package_type: 'TEST_QUANTITY',
        quantity: 2,
        unit_price: money(5900),
        original_unit_price: null,
        line_total: money(11800),
        tests_total: 20,
        unlimited_tests: false,
        validity: { value: 1, unit: 'MONTH' },
      },
    ],
    payment,
    payments: [payment],
    timeline: [
      { event: 'order.created', at: '2026-11-28T10:00:00+00:00' },
      { event: 'payment.created', at: '2026-11-28T10:00:00+00:00' },
    ],
    ...over,
  }
}
