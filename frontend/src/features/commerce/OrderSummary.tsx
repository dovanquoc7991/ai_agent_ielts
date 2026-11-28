import type { ReactNode } from 'react'
import type { Money } from '../../api'
import { formatMoney } from '../../components/ui/money'
import { Skeleton } from '../../components/ui/Skeleton'

export interface OrderSummaryProps {
  variant: 'cart' | 'checkout' | 'order'
  subtotal: Money | null
  discount: Money | null
  /** Coupon code shown in the discount row label. */
  couponCode?: string | null
  total: Money | null
  loading?: boolean
  busy?: boolean
  title?: string
  children?: ReactNode
  footer?: ReactNode
}

/** Totals are rendered exactly as the server returned them; nothing is computed here. */
export function OrderSummary({
  variant,
  subtotal,
  discount,
  couponCode,
  total,
  loading,
  busy,
  title = 'Order summary',
  children,
  footer,
}: OrderSummaryProps) {
  const fmt = (m: Money | null) => (m ? formatMoney(m.amount, m.currency) : '--')
  return (
    <section className={`osum osum--${variant}`} aria-label={title} aria-busy={loading || busy || undefined}>
      <h2 className="osum__title">{title}</h2>
      {children}
      {loading ? (
        <div aria-hidden="true">
          <Skeleton variant="text" />
          <Skeleton variant="text" />
          <Skeleton variant="text" />
        </div>
      ) : (
        <dl className="osum__rows">
          <div>
            <dt>Subtotal</dt>
            <dd className="num">{fmt(subtotal)}</dd>
          </div>
          {discount && discount.amount > 0 && (
            <div className="osum__discount">
              <dt>Discount{couponCode ? ` (${couponCode})` : ''}</dt>
              <dd className="num">
                <span className="visually-hidden">Discount: </span>-{formatMoney(discount.amount, discount.currency)}
              </dd>
            </div>
          )}
          <div className="osum__total">
            <dt>Total</dt>
            <dd className="num">{fmt(total)}</dd>
          </div>
        </dl>
      )}
      <p className="osum__note">Prices include tax.</p>
      {footer}
    </section>
  )
}
