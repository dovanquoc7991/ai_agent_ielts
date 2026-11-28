import { Link } from 'react-router'
import { Ban, Check } from 'lucide-react'
import type { AdminOrder, AdminPayment } from '../../api'
import { Badge, StatusChip } from '../../components/ui/Badge'
import type { DataColumn } from '../../components/ui/DataTable'
import { formatMoney } from '../../components/ui/money'
import { formatDateTime, titleCase } from './ui'
import '../account/account.css'

export const paymentColumns = (): DataColumn<AdminPayment>[] => [
  {
    key: 'order_number',
    header: 'Reference',
    priority: 1,
    isPrimary: true,
    render: (p) => (
      <Link to={`/admin/orders/${p.order_id}`} className="mono">
        {p.provider_reference ?? p.order_number}
      </Link>
    ),
  },
  { key: 'customer', header: 'Customer', priority: 2, render: (p) => p.user?.email ?? '' },
  {
    key: 'method',
    header: 'Method',
    priority: 2,
    render: (p) => (
      <>
        {titleCase(p.method)} {p.is_test && <Badge tone="warning">Test payment</Badge>}
      </>
    ),
  },
  { key: 'amount', header: 'Amount', priority: 1, align: 'end', render: (p) => formatMoney(p.amount.amount, p.amount.currency) },
  { key: 'status', header: 'Status', priority: 1, render: (p) => <StatusChip kind="payment" status={p.status} /> },
  { key: 'created_at', header: 'Date', priority: 3, render: (p) => formatDateTime(p.created_at) },
]

export function UserStatusChip({ status }: { status: string }) {
  const active = status === 'ACTIVE'
  return (
    <Badge tone={active ? 'success' : 'error'} size="md" icon={active ? <Check size={14} /> : <Ban size={14} />}>
      {active ? 'Active' : 'Suspended'}
    </Badge>
  )
}

export const adminOrderColumns = (): DataColumn<AdminOrder>[] => [
  {
    key: 'number',
    header: 'Order',
    priority: 1,
    isPrimary: true,
    render: (o) => (
      <Link to={`/admin/orders/${o.id}`} className="mono">
        {o.number}
      </Link>
    ),
  },
  {
    key: 'customer',
    header: 'Customer',
    priority: 2,
    render: (o) => (o.user ? `${o.user.name} (${o.user.email})` : (o.billing_email ?? '')),
  },
  { key: 'created_at', header: 'Date', priority: 2, render: (o) => formatDateTime(o.created_at) },
  { key: 'total', header: 'Total', priority: 1, align: 'end', render: (o) => formatMoney(o.total.amount, o.total.currency) },
  { key: 'payment_status', header: 'Payment', priority: 1, render: (o) => <StatusChip kind="payment" status={o.payment_status} /> },
  { key: 'status', header: 'Order status', priority: 3, render: (o) => <StatusChip kind="order" status={o.status} /> },
]
