import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Ban, Check, Clock, FlaskConical, Info, Undo2, XCircle } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { isApiError, settingString, usePublicSettings, type OrderDetail } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge, StatusChip } from '../../components/ui/Badge'
import { Breadcrumb } from '../../components/ui/Breadcrumb'
import { Button } from '../../components/ui/Button'
import { CopyButton } from '../../components/ui/CopyButton'
import { ErrorState } from '../../components/ui/ErrorState'
import { RelativeTime, formatDate } from '../../components/ui/RelativeTime'
import { Skeleton, SkeletonRegion } from '../../components/ui/Skeleton'
import { methodLabel } from '../account/columns'
import { OrderSummary } from '../commerce/OrderSummary'
import { CancelOrderDialog } from './CancelOrderDialog'
import { OrderItems } from './OrderItems'
import { OrderTimeline, timelineSteps } from './OrderTimeline'
import { PaymentInstructions } from './PaymentInstructions'
import { statusContent, type StatusKey } from './statusModel'
import { TestCompleteActions } from './TestCompleteActions'
import { useOrderPolling } from './useOrderPolling'

const ICONS: Record<StatusKey, typeof Clock> = {
  'pending-manual': Clock,
  'pending-test': FlaskConical,
  paid: Check,
  failed: XCircle,
  cancelled: Ban,
  refunded: Undo2,
  unknown: Info,
}

const ALERT_TONE = { warning: 'warning', success: 'success', error: 'error', info: 'info', neutral: 'info' } as const

export interface OrderViewProps {
  orderId: string
  variant: 'confirmation' | 'detail'
}

function Chips({ order }: { order: OrderDetail }) {
  return (
    <div className="ochips">
      <span className="ochips__item">
        Order status <StatusChip kind="order" status={order.status} />
      </span>
      <span className="ochips__item">
        Payment status <StatusChip kind="payment" status={order.payment_status} />
        {order.payment?.is_test && (
          <Badge tone="warning" size="sm" icon={<FlaskConical size={12} />}>
            Test
          </Badge>
        )}
      </span>
    </div>
  )
}

export function OrderView({ orderId, variant }: OrderViewProps) {
  const poll = useOrderPolling(orderId)
  const { query, order } = poll
  const settings = usePublicSettings()
  const contactEmail = settingString(settings.data, 'contact_email')
  const location = useLocation()
  const navigate = useNavigate()
  const [cancelOpen, setCancelOpen] = useState(false)
  const [conflict, setConflict] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focused = useRef(false)

  // Move focus to the h1 once, when the order first renders.
  useEffect(() => {
    if (order && !focused.current) {
      focused.current = true
      if (variant === 'confirmation' || (location.state as { placed?: boolean } | null)?.placed) headingRef.current?.focus()
    }
  }, [order, variant, location.state])

  const live = (
    <p className="visually-hidden" role="status" aria-live="polite">
      {poll.announcement}
    </p>
  )

  if (query.isPending) {
    return (
      <>
        {live}
        <SkeletonRegion
          loading
          label="Loading order"
          skeleton={
            <div className="cgrid cgrid--order">
              <Skeleton variant="card" height={220} />
              <Skeleton variant="card" height={220} />
            </div>
          }
        >
          {null}
        </SkeletonRegion>
      </>
    )
  }
  if (query.isError || !order) {
    const gone = isApiError(query.error) && (query.error.status === 404 || query.error.status === 403)
    return (
      <>
        {live}
        {gone ? (
          <ErrorState
            variant="404"
            title="Order not found"
            message="This order doesn't exist or isn't on your account."
            actions={
              <Button variant="secondary" to="/dashboard/orders">
                View my orders
              </Button>
            }
          />
        ) : (
          <ErrorState variant="inline" retrying={query.isFetching} onRetry={() => void query.refetch()} />
        )}
      </>
    )
  }

  const content = statusContent(order)
  const Icon = ICONS[content.key]
  const payment = order.payment
  const pending = poll.pendingPair
  const showInstructions = pending && payment?.provider === 'manual' && payment.status === 'PENDING'
  const heading = variant === 'detail' ? `Order ${order.number}` : content.heading

  const primary: ReactNode =
    variant === 'detail' ? null : content.key === 'paid' || content.key === 'refunded' ? (
      <Button to="/dashboard/packages">View my packages</Button>
    ) : content.key === 'failed' ? (
      <Button to="/contact">Contact support</Button>
    ) : content.key === 'cancelled' ? (
      <Button to="/packages">Browse packages</Button>
    ) : (
      <Button to={`/dashboard/orders/${encodeURIComponent(order.id)}`}>View order</Button>
    )

  const checkRow = pending && (
    <div className="pending-hint">
      <Button variant="ghost" size="sm" loading={poll.checking} onClick={() => void poll.checkNow()}>
        Check status
      </Button>
      {poll.lastCheckedAt && (
        <span className="muted">
          Last checked <RelativeTime iso={new Date(poll.lastCheckedAt).toISOString()} showRelative />
        </span>
      )}
      {(poll.pollState === 'failed' || poll.checkFailed) && (
        <span className="muted">We couldn&apos;t refresh the status. We&apos;ll try again when you return to this page.</span>
      )}
      {poll.pollState === 'capped' && (
        <span className="muted">
          We&apos;ll update this page when your payment is confirmed. You can close it and check back under Orders.
        </span>
      )}
    </div>
  )

  const actions = (
    <div className="oactions">
      {primary}
      {variant === 'confirmation' && (
        <>
          {content.key !== 'paid' && content.key !== 'unknown' && content.key !== 'pending-manual' && content.key !== 'pending-test' ? (
            <Button variant="secondary" to={`/dashboard/orders/${encodeURIComponent(order.id)}`}>
              View order
            </Button>
          ) : (
            <Button variant="secondary" to="/dashboard">
              Go to dashboard
            </Button>
          )}
        </>
      )}
      {variant === 'detail' && (content.key === 'failed' || content.key === 'cancelled' || pending) && (
        <Button variant="secondary" to="/contact">
          Contact support
        </Button>
      )}
      {pending && (
        <Button variant="ghost" onClick={() => setCancelOpen(true)}>
          Cancel {variant === 'confirmation' ? 'this ' : ''}order
        </Button>
      )}
    </div>
  )

  const summary = (
    <OrderSummary
      variant="order"
      title="Order summary"
      subtotal={order.subtotal}
      discount={order.discount}
      couponCode={order.coupon_code}
      total={order.total}
    />
  )

  return (
    <>
      {live}
      {variant === 'detail' && (
        <Breadcrumb items={[{ label: 'Orders', to: '/dashboard/orders' }, { label: order.number }]} />
      )}
      <div className="ohead">
        <span className={`ohead__icon ohead__icon--${content.tone}`} aria-hidden="true">
          <Icon size={24} />
        </span>
        <div>
          <h1 ref={headingRef} tabIndex={-1}>
            {heading}
          </h1>
          <p className="muted">
            {variant === 'confirmation' && (
              <>
                Order <span className="mono">{order.number}</span>
                <CopyButton value={order.number} label="Copy order number" />{' '}
              </>
            )}
            {variant === 'detail' && <CopyButton value={order.number} label="Copy order number" />}
            Placed <time dateTime={order.created_at}>{formatDate(order.created_at)}</time>
          </p>
        </div>
      </div>
      <Chips order={order} />
      {conflict && (
        <Alert tone="warning">This order can&apos;t be cancelled because its payment was just confirmed.</Alert>
      )}
      <Alert tone={ALERT_TONE[content.tone]} role="status" title={variant === 'detail' ? content.heading : undefined}>
        {content.body}
      </Alert>
      {checkRow}
      <TestCompleteActions order={order} />
      <div className="cgrid cgrid--order">
        <div className="cgrid__aside">
          {showInstructions && payment && (
            <PaymentInstructions order={order} payment={payment} contactEmail={contactEmail} />
          )}
          <section className="csection" aria-labelledby="items-heading">
            <h2 id="items-heading">Items</h2>
            <OrderItems items={order.items} />
          </section>
          {variant === 'detail' && (
            <section className="csection" aria-labelledby="timeline-heading">
              <h2 id="timeline-heading">Timeline</h2>
              <OrderTimeline steps={timelineSteps(order)} />
            </section>
          )}
        </div>
        <div className="cgrid__aside">
          {summary}
          {variant === 'detail' && payment && (
            <section className="pay" aria-labelledby="payment-heading">
              <h2 id="payment-heading">Payment</h2>
              <dl className="pay__rows">
                <div className="pay__row">
                  <dt>Method</dt>
                  <dd>
                    {methodLabel(payment)}
                    {payment.is_test && <Badge tone="warning" size="sm">Test</Badge>}
                  </dd>
                </div>
                <div className="pay__row">
                  <dt>Status</dt>
                  <dd>
                    <StatusChip kind="payment" status={payment.status} />
                  </dd>
                </div>
                <div className="pay__row">
                  <dt>Reference</dt>
                  <dd>
                    <span className="mono">{payment.reference ?? order.number}</span>
                    <CopyButton value={payment.reference ?? order.number} label="Copy payment reference" />
                  </dd>
                </div>
                {payment.paid_at && (
                  <div className="pay__row">
                    <dt>Paid on</dt>
                    <dd>
                      <time dateTime={payment.paid_at}>
                        {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(payment.paid_at))}
                      </time>
                    </dd>
                  </div>
                )}
              </dl>
              <Link to="/dashboard/payments">Payment history</Link>
            </section>
          )}
          {actions}
          {content.key === 'paid' && (
            <p className="muted">
              Need a refund? Contact support. Refunds are handled by our team. See the{' '}
              <Link to="/refund-policy">Refund policy</Link> or <Link to="/contact">contact us</Link>.
            </p>
          )}
        </div>
      </div>
      <CancelOrderDialog
        order={order}
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConflict={() => {
          setConflict(true)
          void query.refetch()
        }}
        onGone={() => void navigate('/dashboard/orders', { replace: true })}
        onCancelled={() => {
          window.setTimeout(() => headingRef.current?.focus(), 0)
        }}
      />
    </>
  )
}
