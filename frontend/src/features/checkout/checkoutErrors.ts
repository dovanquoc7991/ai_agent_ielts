import { isApiError, type Cart, type Money } from '../../api'

export interface CheckoutAlert {
  tone: 'warning' | 'error'
  text: string
  /** Offer a "Review cart" link. */
  reviewCart?: boolean
  /** Offer a "View my orders" link (the outcome may be unknown). */
  viewOrders?: boolean
  requestId?: string
  /** Seconds the submit button stays locked (429). */
  lockSeconds?: number
}

export interface CheckoutFailure {
  alert: CheckoutAlert | null
  /** Refreshed cart from a 409 (replace the cache). */
  cart?: Cart
  fieldErrors?: { payment_method?: string; accept_terms?: string }
  /** The 403 unverified-email gate (only when the user is known to be unverified). */
  needsVerification?: boolean
  /** Drop the stored Idempotency-Key (it can no longer be reused). */
  resetKey?: boolean
}

function asCart(data: unknown): Cart | undefined {
  if (typeof data === 'object' && data !== null && Array.isArray((data as { items?: unknown }).items)) {
    return data as Cart
  }
  return undefined
}

/**
 * Maps a failed POST /checkout to UI state by the top-level `reason` (never by message text).
 * A network or timeout failure means the outcome is UNKNOWN: the same Idempotency-Key makes a
 * retry safe, so the order is never duplicated.
 */
export function mapCheckoutError(
  err: unknown,
  ctx: {
    prevCouponCode?: string | null
    formatMoney: (m: Money) => string
    /** The signed-in user's verification state, so a 403 is only read as the email gate when it is. */
    emailVerified?: boolean
  },
): CheckoutFailure {
  if (!isApiError(err) || err.status === 0) {
    return {
      alert: {
        tone: 'warning',
        text: "We couldn't confirm whether your order was placed. Check your orders before trying again, or try again: we won't create a duplicate order.",
        viewOrders: true,
      },
    }
  }
  if (err.status === 401) return { alert: null }
  if (err.status === 403 && ctx.emailVerified === false) {
    return { alert: { tone: 'warning', text: 'Verify your email to place your order.' }, needsVerification: true }
  }
  if (err.status === 409) {
    const cart = asCart(err.data)
    switch (err.reason) {
      case 'price_changed':
        return {
          cart,
          alert: {
            tone: 'warning',
            text: cart
              ? `Prices changed since you added these items. Your new total is ${ctx.formatMoney(cart.total)}.`
              : 'Prices changed since you added these items. Review your cart and try again.',
            reviewCart: !cart,
          },
        }
      case 'item_unavailable': {
        const item = cart?.items.find((i) => !i.available)
        return {
          cart,
          alert: {
            tone: 'error',
            text: `${item?.package.name ?? 'An item'} is no longer available. Remove it from your cart to continue.`,
            reviewCart: true,
          },
        }
      }
      case 'quantity_exceeded': {
        const item = cart?.items.find((i) => i.quantity_exceeded)
        return {
          cart,
          alert: {
            tone: 'error',
            text: item
              ? `Quantity for ${item.package.name} is above the maximum of ${item.max_quantity}.`
              : 'A quantity in your cart is above the maximum.',
            reviewCart: true,
          },
        }
      }
      case 'coupon_invalid':
        return {
          cart,
          alert: {
            tone: 'error',
            text: ctx.prevCouponCode
              ? `Coupon ${ctx.prevCouponCode} no longer applies and was removed.`
              : 'Your coupon no longer applies and was removed.',
            reviewCart: true,
          },
        }
      case 'empty_cart':
        return {
          cart,
          alert: {
            tone: 'warning',
            text: 'Your cart is empty. If you just placed an order, check your orders.',
            viewOrders: true,
          },
        }
      case 'idempotency_key_reuse':
        return {
          resetKey: true,
          alert: {
            tone: 'error',
            text: 'This order attempt was already used with a different payment method. Please try again.',
          },
        }
      default:
        return { cart, alert: { tone: 'error', text: err.message, requestId: err.requestId } }
    }
  }
  if (err.status === 422) {
    const e = err.errors ?? {}
    const fieldErrors = {
      payment_method: e.payment_method?.[0],
      accept_terms: e.accept_terms?.[0],
    }
    const hasField = fieldErrors.payment_method || fieldErrors.accept_terms
    return {
      fieldErrors: hasField ? fieldErrors : undefined,
      resetKey: Boolean(e.idempotency_key),
      alert: hasField ? null : { tone: 'error', text: err.message, requestId: err.requestId },
    }
  }
  if (err.status === 429) {
    const seconds = err.retryAfter ?? 10
    return {
      alert: {
        tone: 'error',
        text: `Too many attempts. Try again in ${seconds} seconds.`,
        lockSeconds: seconds,
      },
    }
  }
  if (err.status >= 500) {
    return {
      alert: {
        tone: 'error',
        text: "Something went wrong on our side. Please try again. Retrying is safe: we won't create a duplicate order.",
        requestId: err.requestId,
      },
    }
  }
  return { alert: { tone: 'error', text: err.message, requestId: err.requestId } }
}
