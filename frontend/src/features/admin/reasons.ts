import { isApiError } from '../../api'

/** Messages for the machine-readable 409/422 `reason` values (never branch on server prose). */
export const REASON_TEXT: Record<string, string> = {
  cannot_suspend_self: 'You cannot suspend your own account.',
  last_admin: 'At least one active admin must remain.',
  cannot_change_own_role: 'You cannot change your own role.',
  role_requires_verified_active: 'Only active users with a verified email can become admins.',
  order_not_cancellable: 'Paid or refunded orders cannot be cancelled. Paid orders can only be refunded.',
  order_not_refundable: 'Only paid orders can be refunded.',
  refund_requires_decision: 'Some tests from this order were already used. Confirm that you want to refund anyway.',
  partial_refund_unsupported: 'Partial refunds are not supported. Refund the full paid amount.',
  coupon_in_use: 'This coupon has been used, so it cannot be deleted. Disable it instead.',
  coupon_redeemed: 'The code of a coupon that was already used cannot be changed.',
  currency_locked: 'The currency cannot be changed because orders already exist.',
  not_confirmable: 'This payment cannot be verified or marked failed manually.',
  invalid_transition: 'This payment is no longer in a state that allows that action.',
  order_not_pending: 'The order is no longer pending.',
  order_already_paid: 'The order is already paid.',
  reference_in_use: 'This bank reference was already used on another payment.',
}

/** Text for a conflict-style failure, or the server message when the reason is unknown. */
export function reasonText(error: unknown): string | undefined {
  if (!isApiError(error)) return undefined
  if (error.reason && REASON_TEXT[error.reason]) return REASON_TEXT[error.reason]
  if (error.status === 409 || error.status === 422) return error.message
  return undefined
}
