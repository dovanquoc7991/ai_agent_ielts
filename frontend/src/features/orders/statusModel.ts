import type { Order } from '../../api'

export type StatusKey = 'pending-manual' | 'pending-test' | 'paid' | 'failed' | 'cancelled' | 'refunded' | 'unknown'
export type StatusTone = 'warning' | 'success' | 'error' | 'info' | 'neutral'

export interface StatusContent {
  key: StatusKey
  tone: StatusTone
  heading: string
  body: string
  /** Text for the polite live region when the order moves into this state. */
  announce: string
}

export const isPendingPair = (o: Pick<Order, 'status' | 'payment_status'> | undefined): boolean =>
  o?.status === 'PENDING' && o?.payment_status === 'PENDING'

/**
 * Copy per (order status, payment status) pair (docs/design/commerce.md 8.1). "Payment confirmed"
 * is only ever produced from a real PAID state.
 */
export function statusContent(order: Pick<Order, 'status' | 'payment_status' | 'number' | 'payment'>): StatusContent {
  const isTest = order.payment?.is_test === true
  const ref = order.payment?.reference ?? order.number
  const status = order.status.toUpperCase()
  const pay = order.payment_status.toUpperCase()

  if (status === 'PENDING' && pay === 'PENDING') {
    return isTest
      ? {
          key: 'pending-test',
          tone: 'warning',
          heading: 'Order placed',
          body: 'This is a test order. No real payment is taken. Your access activates after the test payment is completed.',
          announce: '',
        }
      : {
          key: 'pending-manual',
          tone: 'warning',
          heading: 'Order placed',
          body: "We're waiting for your payment. Your access activates after your payment is confirmed. This isn't instant: we confirm bank transfers manually.",
          announce: '',
        }
  }
  if (status === 'CONFIRMED' && pay === 'PAID') {
    return {
      key: 'paid',
      tone: 'success',
      heading: 'Payment confirmed',
      body: isTest ? 'Test payment completed. No money was taken.' : 'Your package is now active.',
      announce: 'Payment confirmed. Your package is now active.',
    }
  }
  if (status === 'PENDING' && pay === 'FAILED') {
    return {
      key: 'failed',
      tone: 'error',
      heading: 'Payment failed',
      body: `We couldn't confirm a payment for this order, so your access has not been activated. If you already sent a transfer, contact us and quote reference ${ref}.`,
      announce: 'Payment failed.',
    }
  }
  if (status === 'CANCELLED') {
    return {
      key: 'cancelled',
      tone: 'neutral',
      heading: 'Order cancelled',
      body: `This order was cancelled and no access was activated. If you already sent a transfer, contact us and quote reference ${ref}.`,
      announce: 'Order cancelled.',
    }
  }
  if (status === 'REFUNDED') {
    return {
      key: 'refunded',
      tone: 'info',
      heading: 'Order refunded',
      body: 'This order was refunded. Check My packages to see your current access.',
      announce: 'Order refunded.',
    }
  }
  return {
    key: 'unknown',
    tone: 'info',
    heading: `Order ${order.number}`,
    body: `Status: ${order.status}, payment: ${order.payment_status}.`,
    announce: '',
  }
}
