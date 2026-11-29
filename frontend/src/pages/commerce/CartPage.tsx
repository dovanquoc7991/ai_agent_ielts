import { useRef, useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { formatMoney } from '../../components/ui/money'
import { Skeleton, SkeletonRegion } from '../../components/ui/Skeleton'
import { PageTransition } from '../../components/motion/PageTransition'
import { withNext } from '../../features/auth/redirect'
import { CartLine } from '../../features/cart/CartLine'
import { useCart } from '../../features/cart/cartContext'
import { CouponForm } from '../../features/cart/CouponForm'
import { MergeFailedAlert } from '../../features/cart/MergeFailedAlert'
import { TotalsAnnouncer } from '../../features/cart/TotalsAnnouncer'
import { useRemoveWithUndo } from '../../features/cart/useRemoveWithUndo'
import { OrderSummary } from '../../features/commerce/OrderSummary'
import { TestModeNotice } from '../../features/commerce/TestModeNotice'
import { usePaymentMethods } from '../../features/commerce/usePaymentMethods'
import { Seo } from '../../seo'
import '../../features/account/account.css'
import '../../features/cart/cart.css'
import '../../features/commerce/commerce.css'

export default function CartPage() {
  const cart = useCart()
  const methods = usePaymentMethods()
  const removeWithUndo = useRemoveWithUndo()
  const [lineErrors, setLineErrors] = useState<Record<number, string>>({})
  const headingRef = useRef<HTMLHeadingElement>(null)

  const hasTest = methods.data?.some((m) => m.is_test) ?? false
  const hasManual = methods.data?.some((m) => !m.is_test && m.method === 'bank_transfer') ?? false
  const count = cart.count
  const empty = cart.status === 'ready' && cart.lines.length === 0
  const guestFallback = cart.isGuest && cart.status === 'error' && cart.lines.length > 0
  const blocked = cart.hasUnavailable || guestFallback || cart.lines.some((l) => l.quantityExceeded)
  const checkoutTo = cart.isGuest ? withNext('/login', '/checkout') : '/checkout'
  const total = cart.total ? formatMoney(cart.total.amount, cart.total.currency) : null

  const onQuantity = async (id: number, quantity: number) => {
    setLineErrors((e) => ({ ...e, [id]: '' }))
    try {
      await cart.setQuantity(id, quantity)
    } catch {
      setLineErrors((e) => ({ ...e, [id]: "We couldn't update this item. Try again." }))
      cart.refetch()
    }
  }

  const onRemove = async (id: number) => {
    const index = cart.lines.findIndex((l) => l.id === id)
    const name = cart.lines[index]?.package.name ?? 'Item'
    const ok = await removeWithUndo(id, name)
    if (!ok) return
    // Focus the next line's Remove button, else the previous one, else the heading.
    window.setTimeout(() => {
      const buttons = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-remove]'))
      const target = buttons[Math.min(index, buttons.length - 1)]
      ;(target ?? headingRef.current)?.focus()
    }, 0)
  }

  const checkoutButton = (full: boolean) => (
    <Button
      fullWidth={full}
      size={full ? 'lg' : 'md'}
      to={checkoutTo}
      disabled={blocked}
      aria-describedby={blocked ? 'cart-blocked' : undefined}
    >
      Checkout
    </Button>
  )

  let body
  if (cart.status === 'loading') {
    body = (
      <SkeletonRegion
        loading
        label="Loading cart"
        skeleton={
          <div className="cgrid cgrid--cart">
            <div className="clines">
              <Skeleton variant="card" height={140} />
              <Skeleton variant="card" height={140} />
            </div>
            <Skeleton variant="card" height={200} />
          </div>
        }
      >
        {null}
      </SkeletonRegion>
    )
  } else if (cart.status === 'error' && !guestFallback) {
    body = <ErrorState variant="inline" title="We couldn't load your cart" onRetry={cart.refetch} />
  } else if (empty) {
    body = (
      <EmptyState
        title="Your cart is empty"
        description="Add a package to get started."
        action={<Button to="/packages">Explore packages</Button>}
      />
    )
  } else {
    body = (
      <div className="cgrid cgrid--cart">
        <ul className="clines" aria-label="Items in your cart">
          {cart.lines.map((line) => (
            <CartLine
              key={line.id}
              line={line}
              pending={cart.pendingLines.has(line.id)}
              error={lineErrors[line.id]}
              onQuantity={(id, q) => void onQuantity(id, q)}
              onRemove={(id) => void onRemove(id)}
            />
          ))}
        </ul>
        <aside className="cgrid__aside" aria-label="Order summary">
          <OrderSummary
            variant="cart"
            subtotal={cart.subtotal}
            discount={cart.discount}
            couponCode={cart.coupon?.code}
            total={cart.total}
            busy={cart.pendingLines.size > 0}
            footer={
              <>
                <CouponForm
                  guest={cart.isGuest}
                  coupon={cart.coupon}
                  discount={cart.discount}
                  onApply={cart.applyCoupon}
                  onRemove={cart.removeCoupon}
                />
                <div className="cart-inline-cta">
                  {checkoutButton(true)}
                  {blocked && (
                    <p id="cart-blocked" className="muted">
                      {guestFallback ? 'Prices could not be loaded. Try again.' : 'Remove unavailable items to continue.'}
                    </p>
                  )}
                </div>
                <p className="muted">
                  {cart.isGuest
                    ? "You'll log in or create an account to place your order. Your cart is saved."
                    : hasManual
                      ? 'You pay by bank transfer. Access activates after your payment is confirmed.'
                      : null}
                </p>
              </>
            }
          />
        </aside>
      </div>
    )
  }

  const showBar = !empty && cart.status !== 'loading' && !(cart.status === 'error' && !guestFallback)

  return (
    <PageTransition>
      <Seo title="Cart" noindex canonicalPath={false} />
      <div className={showBar ? 'cpage cpage--has-bar' : 'cpage'}>
        <h1 ref={headingRef} tabIndex={-1}>
          Cart{count > 0 && <span className="muted"> ({count} {count === 1 ? 'item' : 'items'})</span>}
        </h1>
        {hasTest && <TestModeNotice />}
        {cart.mergeFailed ? (
          <MergeFailedAlert>Try again to add them to your cart, or discard them and continue with your current cart.</MergeFailedAlert>
        ) : (
          cart.mergePending && (
            <Alert tone="info" role="status">
              Items from before you logged in are still being added.
            </Alert>
          )
        )}
        {body}
        <TotalsAnnouncer count={count} total={cart.total} ready={cart.status === 'ready'} />
      </div>
      {showBar && (
        <div className="cart-bar" role="region" aria-label="Checkout">
          <span className="cart-bar__total">Total {total ?? '--'}</span>
          {checkoutButton(false)}
        </div>
      )}
    </PageTransition>
  )
}
