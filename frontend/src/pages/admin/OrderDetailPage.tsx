import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { cancelAdminOrder, getAdminOrder, isApiError } from '../../api'
import { StatusChip } from '../../components/ui/Badge'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { formatMoney } from '../../components/ui/money'
import { adminKeys } from '../../features/admin/keys'
import { reasonText } from '../../features/admin/reasons'
import { RefundDialog } from '../../features/admin/RefundDialog'
import { useAdminMutation } from '../../features/admin/useAdminMutation'
import { VerifyPaymentDialog } from '../../features/admin/VerifyPaymentDialog'
import { AdminPageHeader, AdminSeo, FormAlert, ReasonDialog, titleCase } from '../../features/admin/ui'
import { OrderTimeline, timelineSteps } from '../../features/orders/OrderTimeline'
import '../pages.css'
import '../../features/commerce/commerce.css'

export default function AdminOrderDetailPage() {
  const { orderId = '' } = useParams()
  const [dialog, setDialog] = useState<'cancel' | 'refund' | 'verify' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const query = useQuery({
    queryKey: adminKeys.detail('orders', orderId),
    queryFn: ({ signal }) => getAdminOrder(orderId, signal),
  })
  const order = query.data

  const cancel = useAdminMutation((reason: string) => cancelAdminOrder(orderId, reason || undefined), {
    success: 'Order cancelled.',
    onSuccess: () => setDialog(null),
    onError: (err) => {
      setDialog(null)
      setError(reasonText(err) ?? null)
    },
  })

  if (query.isError) {
    const nf = isApiError(query.error) && query.error.status === 404
    return (
      <>
        <AdminSeo title="Order" />
        <ErrorState variant={nf ? '404' : 'inline'} title={nf ? 'Order not found' : undefined} onRetry={nf ? undefined : () => void query.refetch()} homeHref="/admin/orders" />
      </>
    )
  }
  if (!order) {
    return (
      <div className="stack" aria-busy="true">
        <AdminSeo title="Order" />
        <Skeleton variant="title" width="40%" />
        <Skeleton variant="card" height={240} />
      </div>
    )
  }

  const money = (m: { amount: number; currency: string }) => formatMoney(m.amount, m.currency)
  const payment = order.payments[order.payments.length - 1] ?? order.payment ?? null
  const canVerify = !!payment && payment.status === 'PENDING' && payment.provider === 'manual' && order.status === 'PENDING'
  const canCancel = order.status === 'PENDING'
  const canRefund = order.payment_status === 'PAID' && order.refund.refundable !== false

  return (
    <div className="stack">
      <AdminSeo title={`Order ${order.number}`} />
      <AdminPageHeader
        title={`Order ${order.number}`}
        breadcrumb={[{ label: 'Orders', to: '/admin/orders' }, { label: order.number }]}
        actions={
          <>
            {canVerify && <Button onClick={() => setDialog('verify')}>Verify payment</Button>}
            {canRefund && (
              <Button variant="danger" onClick={() => { setError(null); setDialog('refund') }}>
                Refund
              </Button>
            )}
            {canCancel && (
              <Button variant="secondary" onClick={() => { setError(null); setDialog('cancel') }}>
                Cancel order
              </Button>
            )}
          </>
        }
      />
      <FormAlert message={error} />
      {!canCancel && order.status === 'CONFIRMED' && <p className="adm-note">Paid orders can only be refunded.</p>}

      <div className="adm-cols adm-cols--detail">
        <div className="stack">
          <Card as="section" padding="lg">
            <h2>Items</h2>
            <ul className="adm-rows">
              {order.items.map((it, i) => (
                <li key={i} className="adm-row">
                  <span className="adm-row__main">
                    {it.package_name} <span className="adm-note">x {it.quantity} at {money(it.unit_price)}</span>
                  </span>
                  <strong>{money(it.line_total)}</strong>
                </li>
              ))}
            </ul>
            <dl className="adm-dl">
              <dt>Subtotal</dt>
              <dd>{money(order.subtotal)}</dd>
              {order.discount.amount > 0 && (
                <>
                  <dt>Discount{order.coupon_code ? ` (${order.coupon_code})` : ''}</dt>
                  <dd>-{money(order.discount)}</dd>
                </>
              )}
              <dt>Total</dt>
              <dd>
                <strong>{money(order.total)}</strong>
              </dd>
            </dl>
          </Card>
          <Card as="section" padding="lg">
            <h2>Timeline</h2>
            <OrderTimeline steps={timelineSteps(order)} />
          </Card>
        </div>
        <div className="stack">
          <Card as="section" padding="lg">
            <h2>Customer</h2>
            {order.user ? (
              <p>
                <Link to={`/admin/users/${order.user.id}`}>{order.user.name}</Link>
                <br />
                {order.user.email}
              </p>
            ) : (
              <p>{order.billing_email}</p>
            )}
            <StatusChip kind="order" status={order.status} />
          </Card>
          <Card as="section" padding="lg">
            <h2>Payment</h2>
            {payment ? (
              <>
                <dl className="adm-dl">
                  <dt>Method</dt>
                  <dd>
                    {titleCase(payment.method)} {payment.is_test && <Badge tone="warning">Test payment</Badge>}
                  </dd>
                  <dt>Reference</dt>
                  <dd className="adm-code">{payment.reference ?? 'None'}</dd>
                  <dt>Amount</dt>
                  <dd>{money(payment.amount)}</dd>
                  <dt>Status</dt>
                  <dd>
                    <StatusChip kind="payment" status={payment.status} />
                  </dd>
                </dl>
                {payment.failure_reason && <p className="adm-note">Failure: {payment.failure_reason}</p>}
              </>
            ) : (
              <p className="adm-note">No payment yet.</p>
            )}
          </Card>
        </div>
      </div>

      <ReasonDialog
        open={dialog === 'cancel'}
        title="Cancel this order?"
        description="The customer's order will be cancelled. No access has been granted."
        confirmLabel="Cancel order"
        destructive
        loading={cancel.isPending}
        disabled={cancel.throttle.locked}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => cancel.mutate(reason)}
      />
      {dialog === 'refund' && <RefundDialog order={order} onClose={() => setDialog(null)} />}
      {dialog === 'verify' && payment && (
        <VerifyPaymentDialog
          target={{
            id: payment.id,
            orderNumber: order.number,
            customer: order.user?.email ?? order.billing_email,
            amount: payment.amount,
            method: titleCase(payment.method),
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
