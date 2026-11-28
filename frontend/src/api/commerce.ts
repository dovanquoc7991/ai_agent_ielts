import { api } from './client'
import type { OrderDetail } from './auth'
import type { Money, PackageType, ValidityUnit } from './types'

/** Types and calls for the Sprint 4 commerce endpoints (docs/api-contract.md "Commerce (Sprint 4)"). */

export interface CartPackage {
  id: number
  slug: string
  name: string
  type: PackageType
  tests_total: number | null
  unlimited_tests: boolean
  validity: { value: number; unit: ValidityUnit } | null
}

export interface CartItem {
  id: number
  quantity: number
  max_quantity: number
  quantity_exceeded: boolean
  available: boolean
  package: CartPackage
  unit_price: Money
  original_unit_price: Money | null
  line_total: Money
}

export interface CartCoupon {
  code: string
  label: string
  discount_type: string
  discount_value: number
}

export interface Cart {
  items: CartItem[]
  item_count: number
  currency: string
  subtotal: Money
  discount: Money
  total: Money
  coupon: CartCoupon | null
  coupon_removed_reason: 'invalid' | 'already_used' | null
  requires_payment: boolean
  has_unavailable_items: boolean
}

export interface CartAdjusted {
  package_id: number
  name: string
  requested: number
  applied: number
  max: number
}

export interface CartDropped {
  package_id: number
  slug: string
  reason: 'unavailable' | 'cart_full'
}

export interface CartResponse {
  data: Cart
  adjusted?: CartAdjusted[]
  dropped?: CartDropped[]
  meta?: { result?: 'added' | 'updated' | 'unchanged' }
}

export interface PaymentMethod {
  id: string
  label: string
  description: string
  method: string
  is_test: boolean
}

export interface CheckoutBody {
  payment_method?: string
  accept_terms: boolean
  expected_total?: Money
}

const CART = '/api/v1/cart'

export const getCart = (signal?: AbortSignal) => api.get<CartResponse>(CART, { signal })

export const addCartItem = (body: { package_id: number; quantity?: number }, signal?: AbortSignal) =>
  api.post<CartResponse>(`${CART}/items`, body, { signal })

export const setCartItemQuantity = (itemId: number, quantity: number, signal?: AbortSignal) =>
  api.patch<CartResponse>(`${CART}/items/${itemId}`, { quantity }, { signal })

export const removeCartItem = (itemId: number, signal?: AbortSignal) =>
  api.delete<CartResponse>(`${CART}/items/${itemId}`, { signal })

export const applyCartCoupon = (code: string, signal?: AbortSignal) =>
  api.post<CartResponse>(`${CART}/coupon`, { code }, { signal })

export const removeCartCoupon = (signal?: AbortSignal) => api.delete<CartResponse>(`${CART}/coupon`, { signal })

export const mergeCart = (items: { package_id: number; quantity: number }[], signal?: AbortSignal) =>
  api.post<CartResponse>(`${CART}/merge`, { items }, { signal })

export const getPaymentMethods = (signal?: AbortSignal) =>
  api.get<{ data: PaymentMethod[] }>('/api/v1/payment-methods', { signal })

/** 201 new order, 200 for a repeated Idempotency-Key (same order). Sends no prices. */
export async function checkout(body: CheckoutBody, idempotencyKey: string, signal?: AbortSignal): Promise<OrderDetail> {
  const res = await api.post<{ data: OrderDetail }>('/api/v1/checkout', body, {
    signal,
    headers: { 'Idempotency-Key': idempotencyKey },
  })
  return res.data
}

export const cancelOrder = (id: string, signal?: AbortSignal) =>
  api.post<{ data: OrderDetail }>(`/api/v1/account/orders/${encodeURIComponent(id)}/cancel`, undefined, { signal })

export const completeTestPayment = (paymentId: string, outcome: 'success' | 'failure' = 'success', signal?: AbortSignal) =>
  api.post<{ data: OrderDetail }>(`/api/v1/payments/${encodeURIComponent(paymentId)}/test-complete`, { outcome }, { signal })
