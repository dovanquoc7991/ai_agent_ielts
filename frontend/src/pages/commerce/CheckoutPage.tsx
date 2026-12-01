import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { checkout, getPackage, isApiError, usePublicSettings, type Money } from '../../api'
import { PageTransition } from '../../components/motion/PageTransition'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { Checkbox } from '../../components/ui/fields'
import { formatMoney } from '../../components/ui/money'
import { Skeleton, SkeletonRegion } from '../../components/ui/Skeleton'
import { useAuth } from '../../features/auth/authContext'
import { ResendButton } from '../../features/auth/ResendButton'
import { useResendVerification } from '../../features/auth/useResendVerification'
import { CartLine } from '../../features/cart/CartLine'
import { CouponForm } from '../../features/cart/CouponForm'
import { TotalsAnnouncer } from '../../features/cart/TotalsAnnouncer'
import { addErrorText } from '../../features/cart/usePurchase'
import { useCheckoutCart } from '../../features/cart/useCheckoutCart'
import { mapCheckoutError, type CheckoutAlert } from '../../features/checkout/checkoutErrors'
import { clearIdempotencyKey, fingerprintOf, getIdempotencyKey } from '../../features/checkout/idempotency'
import { PaymentMethodPicker } from '../../features/checkout/PaymentMethodPicker'
import { OrderSummary } from '../../features/commerce/OrderSummary'
import { TestModeNotice } from '../../features/commerce/TestModeNotice'
import { usePaymentMethods } from '../../features/commerce/usePaymentMethods'
import { Seo } from '../../seo'
import '../../features/account/account.css'
import '../../features/cart/cart.css'
import '../../features/commerce/commerce.css'

const fmt = (m: Money) => formatMoney(m.amount, m.currency)

export default function CheckoutPage() {
  const [params] = useSearchParams()
  // Buy now lands here with ?package=<slug>: the server cart is replaced with that one package.
  const slug = params.get('package')
  const cart = useCheckoutCart({ enabled: !slug })
  const { replaceWith } = cart
  const auth = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const settings = usePublicSettings()
  const methodsQuery = usePaymentMethods()
  const resend = useResendVerification()

  const [method, setMethod] = useState<string | null>(null)
  const [terms, setTerms] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<{ method?: string; terms?: string }>({})
  const [alert, setAlert] = useState<CheckoutAlert | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [lockedUntil, setLockedUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [verifiedNote, setVerifiedNote] = useState('')
  const [prepFailure, setPrepFailure] = useState<{ slug: string; text: string; retry: boolean } | null>(null)
  const [prepAttempt, setPrepAttempt] = useState(0)
  const [prepDone, setPrepDone] = useState<number | null>(null)
  const [lineErrors, setLineErrors] = useState<Record<number, string>>({})
  const prepStarted = useRef<string | null>(null)
  const prepRun = useRef(0)
  const lock = useRef(false)
  const alertRef = useRef<HTMLDivElement>(null)
  const termsRef = useRef<HTMLInputElement>(null)
  const wasUnverified = useRef(false)

  const methods = useMemo(() => methodsQuery.data ?? [], [methodsQuery.data])
  const defaultMethod = (methods.find((m) => !m.is_test) ?? methods[0])?.id ?? ''
  const selected = method && methods.some((m) => m.id === method) ? method : defaultMethod
  const hasTest = methods.some((m) => m.is_test)

  const user = auth.user
  const verificationRequired = settings.data?.email_verification_required_for_checkout !== false
  const unverified = Boolean(user && !user.email_verified && verificationRequired)
  const items = cart.items
  const requiresPayment = cart.cart?.requires_payment ?? true
  const coupon = cart.cart?.coupon ?? null
  const empty = cart.status === 'ready' && items.length === 0
  const noMethods = requiresPayment && methodsQuery.isSuccess && methods.length === 0
  const locked = lockedUntil > now
  const gated =
    unverified || cart.hasUnavailable || noMethods || cart.pendingLines.size > 0 || items.some((i) => i.quantity_exceeded)
  const total = cart.cart?.total ?? null
  const prepError = slug && prepFailure?.slug === slug ? prepFailure : null

  // Replace the cart once per slug and attempt (the ref survives StrictMode's effect re-run).
  useEffect(() => {
    if (!slug) return
    const key = `${slug}#${prepAttempt}`
    if (prepStarted.current === key) return
    prepStarted.current = key
    const run = ++prepRun.current
    void (async () => {
      try {
        const { data: pkg } = await getPackage(slug)
        await replaceWith(pkg.id)
        setPrepDone(run)
      } catch (err) {
        const unavailable =
          isApiError(err) && (err.status === 404 || err.status === 409 || err.reason === 'item_unavailable')
        setPrepFailure({ slug, text: addErrorText(err), retry: !unavailable })
      }
    })()
  }, [slug, prepAttempt, replaceWith])

  // Then drop the param, but only if this page is still showing that run: a user who navigated away
  // mid-request (page unmounted, or another ?package started a newer run) is not dragged back.
  useEffect(() => {
    if (slug && prepDone !== null && prepDone === prepRun.current) void navigate('/checkout', { replace: true })
  }, [slug, prepDone, navigate])

  // Focus the form-level alert when it appears.
  useEffect(() => {
    if (alert) alertRef.current?.focus()
  }, [alert])

  // 429 countdown.
  useEffect(() => {
    if (lockedUntil <= Date.now()) return
    const t = window.setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= lockedUntil) window.clearInterval(t)
    }, 500)
    return () => window.clearInterval(t)
  }, [lockedUntil])

  // Re-check the account when the user comes back from verifying their email.
  useEffect(() => {
    if (!unverified) return
    wasUnverified.current = true
    const onFocus = () => void auth.refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [unverified, auth])
  useEffect(() => {
    if (!unverified && wasUnverified.current && user?.email_verified) {
      wasUnverified.current = false
      setVerifiedNote('Email verified. You can place your order now.')
    }
  }, [unverified, user?.email_verified])

  // Leaving mid-request would lose the outcome.
  useEffect(() => {
    if (!submitting) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [submitting])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (lock.current || submitting || locked) return
    if (gated || !total || empty) return
    const errs: { method?: string; terms?: string } = {}
    if (requiresPayment && !selected) errs.method = 'Select a payment method.'
    if (!terms) errs.terms = 'You must accept the terms to place your order.'
    setFieldErrors(errs)
    if (errs.terms) {
      termsRef.current?.focus()
      return
    }
    if (errs.method) return

    lock.current = true
    setSubmitting(true)
    setAlert(null)
    const chosen = requiresPayment ? selected : undefined
    const key = getIdempotencyKey(fingerprintOf(items, coupon?.code, chosen))
    const prevCouponCode = coupon?.code
    try {
      const order = await checkout(
        { payment_method: chosen, accept_terms: true, expected_total: total },
        key,
      )
      clearIdempotencyKey()
      const zero: Money = { amount: 0, currency: total.currency }
      cart.replaceCached({
        items: [],
        item_count: 0,
        currency: total.currency,
        subtotal: zero,
        discount: zero,
        total: zero,
        coupon: null,
        coupon_removed_reason: null,
        requires_payment: false,
        has_unavailable_items: false,
      })
      void qc.invalidateQueries({ queryKey: ['account'] })
      void navigate(`/orders/${encodeURIComponent(order.id)}/confirmation`, { replace: true, state: { placed: true } })
    } catch (err) {
      const failure = mapCheckoutError(err, { prevCouponCode, formatMoney: fmt, emailVerified: user?.email_verified })
      if (failure.cart) cart.replaceCached(failure.cart)
      else if (isApiError(err) && err.status === 409) void cart.refetch()
      if (failure.resetKey) clearIdempotencyKey()
      if (failure.fieldErrors) {
        setFieldErrors({ method: failure.fieldErrors.payment_method, terms: failure.fieldErrors.accept_terms })
      }
      // Any 403 may mean the account changed (verification, suspension): re-sync it.
      if (isApiError(err) && err.status === 403) void auth.refresh()
      if (failure.alert?.lockSeconds) {
        setLockedUntil(Date.now() + failure.alert.lockSeconds * 1000)
        setNow(Date.now())
      }
      setAlert(failure.alert)
    } finally {
      lock.current = false
      setSubmitting(false)
    }
  }

  const onQuantity = async (id: number, quantity: number) => {
    setLineErrors((e) => ({ ...e, [id]: '' }))
    try {
      await cart.setQuantity(id, quantity)
    } catch {
      setLineErrors((e) => ({ ...e, [id]: "We couldn't update the quantity. Try again." }))
      void cart.refetch()
    }
  }

  const label = requiresPayment ? `Place order - ${total ? fmt(total) : '--'}` : 'Place order'
  const selectedIsTest = methods.find((m) => m.id === selected)?.is_test ?? false

  let body
  if (prepError) {
    body = (
      <Alert
        tone="error"
        role="alert"
        action={
          prepError.retry ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setPrepFailure(null)
                setPrepAttempt((n) => n + 1)
              }}
            >
              Try again
            </Button>
          ) : undefined
        }
      >
        {prepError.text} <Link to="/packages">Browse packages</Link>
      </Alert>
    )
  } else if (slug || cart.status === 'loading') {
    body = (
      <SkeletonRegion
        loading
        label="Loading checkout"
        skeleton={
          <div className="cgrid cgrid--checkout">
            <Skeleton variant="card" height={240} />
            <Skeleton variant="card" height={200} />
          </div>
        }
      >
        {null}
      </SkeletonRegion>
    )
  } else if (cart.status === 'error') {
    body = <ErrorState variant="inline" title="We couldn't load your order" onRetry={() => void cart.refetch()} />
  } else if (empty) {
    body = (
      <EmptyState
        title="Nothing to check out yet"
        description="Choose a package to get started."
        action={<Button to="/packages">Browse packages</Button>}
      />
    )
  } else {
    body = (
      <div className="cgrid cgrid--checkout">
        <div className="cform">
          <section className="csection" aria-labelledby="co-coupon">
            <h2 id="co-coupon">Coupon code</h2>
            <CouponForm
              coupon={coupon}
              discount={cart.cart?.discount}
              disabled={submitting}
              onApply={cart.applyCoupon}
              onRemove={cart.removeCoupon}
            />
          </section>
          <form className="cform" onSubmit={(e) => void submit(e)} noValidate aria-busy={submitting || undefined}>
            {alert && (
              <div ref={alertRef} tabIndex={-1} className="cform__alert">
                <Alert tone={alert.tone} role="alert">
                  {alert.text}
                  {alert.requestId && <> Reference: {alert.requestId}</>}
                  {alert.browsePackages && (
                    <>
                      {' '}
                      <Link to="/packages">Browse packages</Link>
                    </>
                  )}
                  {alert.viewOrders && (
                    <>
                      {' '}
                      <Link to="/dashboard/orders">View my orders</Link>
                    </>
                  )}
                </Alert>
              </div>
            )}
            {requiresPayment ? (
              methodsQuery.isPending ? (
                <Skeleton variant="card" height={120} />
              ) : methodsQuery.isError ? (
                <ErrorState variant="inline" title="We couldn't load payment methods" onRetry={() => void methodsQuery.refetch()} />
              ) : noMethods ? (
                <section className="csection">
                  <h2>Payment method</h2>
                  <Alert tone="error">
                    No payment method is available right now. Try again later or <Link to="/contact">contact us</Link>.
                  </Alert>
                </section>
              ) : (
                <PaymentMethodPicker
                  methods={methods}
                  value={selected}
                  onChange={setMethod}
                  error={fieldErrors.method}
                  disabled={submitting}
                />
              )
            ) : (
              <section className="csection">
                <h2>Payment method</h2>
                <p>No payment is needed for this order.</p>
              </section>
            )}
            <section className="csection" aria-labelledby="co-review">
              <h2 id="co-review">Review</h2>
              {user && (
                <p className="muted">
                  Placing order as {user.name} ({user.email})
                </p>
              )}
              <Checkbox
                ref={termsRef}
                label="I agree to the Terms of Service and Refund policy"
                checked={terms}
                disabled={submitting}
                error={fieldErrors.terms}
                onChange={(e) => {
                  setTerms(e.target.checked)
                  if (e.target.checked) setFieldErrors((f) => ({ ...f, terms: undefined }))
                }}
              />
              <p className="muted">
                Read the{' '}
                <a href="/terms" target="_blank" rel="noopener noreferrer">
                  Terms of Service<span className="visually-hidden"> (opens in new tab)</span>
                </a>{' '}
                and{' '}
                <a href="/refund-policy" target="_blank" rel="noopener noreferrer">
                  Refund policy<span className="visually-hidden"> (opens in new tab)</span>
                </a>
                .
              </p>
              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={submitting}
                aria-disabled={gated || locked || undefined}
                aria-describedby={unverified ? 'co-verify-note' : undefined}
              >
                {label}
              </Button>
              {unverified && (
                <p id="co-verify-note" className="muted">
                  Verify your email to place your order.
                </p>
              )}
              {!unverified && requiresPayment && !selectedIsTest && methods.length > 0 && (
                <p className="muted">You won&apos;t be charged online. You pay by bank transfer after this step.</p>
              )}
            </section>
          </form>
        </div>
        <aside className="cgrid__aside" aria-label="Order summary">
          <OrderSummary
            variant="checkout"
            subtotal={cart.cart?.subtotal ?? null}
            discount={cart.cart?.discount ?? null}
            couponCode={coupon?.code}
            total={total}
            busy={submitting || cart.pendingLines.size > 0}
          >
            <ul className="clines" aria-label="Items in this order">
              {items.map((item) => (
                <CartLine
                  key={item.id}
                  item={item}
                  pending={cart.pendingLines.has(item.id)}
                  error={lineErrors[item.id]}
                  onQuantity={submitting ? undefined : (id, q) => void onQuantity(id, q)}
                />
              ))}
            </ul>
          </OrderSummary>
        </aside>
      </div>
    )
  }

  return (
    <PageTransition>
      <Seo title="Checkout" noindex canonicalPath={false} />
      <div className="cpage">
        <h1>Checkout</h1>
        {unverified && (
          <Alert
            tone="warning"
            role="status"
            title="Verify your email to place your order"
            action={
              <div className="oactions">
                <ResendButton resend={resend} label="Resend email" variant="secondary" size="sm" />
                <Button variant="link" size="sm" to="/verify-email">
                  Open verification page
                </Button>
              </div>
            }
          >
            We sent a verification link to {user?.email}. Verify it, then come back to this page.
          </Alert>
        )}
        <p className="visually-hidden" role="status" aria-live="polite">
          {verifiedNote}
        </p>
        {hasTest && <TestModeNotice />}
        {body}
        <TotalsAnnouncer count={cart.count} total={total} ready={cart.status === 'ready' && !slug} />
      </div>
    </PageTransition>
  )
}
