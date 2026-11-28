import type { Order, Payment } from '../../api'
import { Link } from 'react-router'
import { Badge, StatusChip } from '../../components/ui/Badge'
import { CopyButton } from '../../components/ui/CopyButton'
import type { DataColumn } from '../../components/ui/DataTable'
import { formatMoney } from '../../components/ui/money'
import { formatDate } from '../../components/ui/RelativeTime'

export function titleCase(s: string): string {
  return s
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

/** "bank_transfer" is the method key; `manual` is the provider key. Unknown keys are title-cased. */
export function methodLabel(p: Pick<Payment, 'provider' | 'method'>): string {
  if (p.provider === 'manual' || p.method === 'bank_transfer') return 'Bank transfer'
  if (p.provider === 'test') return 'Test payment'
  return titleCase(p.method || p.provider)
}

/** First item name, plus "+n more" for multi-item orders (snapshot data, never invented). */
export function orderPackageLabel(order: Order): string {
  const first = order.items[0]?.package_name
  if (!first) return ''
  return order.items.length > 1 ? `${first}, +${order.items.length - 1} more` : first
}

const DateCell = ({ iso }: { iso: string }) => <time dateTime={iso}>{formatDate(iso)}</time>

export function paymentColumns(opts: { showMethod?: boolean } = {}): DataColumn<Payment>[] {
  const cols: DataColumn<Payment>[] = [
    {
      key: 'id',
      header: 'Transaction ID',
      priority: 1,
      isPrimary: true,
      render: (p) => (
        <span className="mono-cell">
          <span className="mono">{p.id}</span>
          <CopyButton value={p.id} label={`Copy transaction ID ${p.id}`} />
          <span className="muted-line">
            Order <Link to={`/dashboard/orders/${encodeURIComponent(p.order_id)}`}>{p.order_id}</Link>
          </span>
        </span>
      ),
    },
    {
      key: 'method',
      header: 'Payment method',
      mobileLabel: 'Method',
      priority: 3,
      render: (p) => (
        <span>
          {methodLabel(p)}{' '}
          {p.is_test && (
            <Badge tone="warning" size="sm">
              Test
            </Badge>
          )}
        </span>
      ),
    },
    { key: 'created_at', header: 'Date', priority: 2, render: (p) => <DateCell iso={p.created_at} /> },
    {
      key: 'amount',
      header: 'Amount',
      priority: 1,
      align: 'end',
      nowrap: true,
      render: (p) => <span className="num">{formatMoney(p.amount.amount, p.amount.currency)}</span>,
    },
    { key: 'status', header: 'Status', priority: 1, render: (p) => <StatusChip kind="payment" status={p.status} /> },
  ]
  return opts.showMethod === false ? cols.filter((c) => c.key !== 'method') : cols
}

export function orderColumns(): DataColumn<Order>[] {
  return [
    {
      key: 'id',
      header: 'Order ID',
      priority: 1,
      isPrimary: true,
      render: (o) => (
        <Link className="mono" to={`/dashboard/orders/${encodeURIComponent(o.id)}`}>
          {o.number ?? o.id}
        </Link>
      ),
    },
    { key: 'package', header: 'Package', priority: 1, render: (o) => <span className="clamp-2">{orderPackageLabel(o)}</span> },
    { key: 'created_at', header: 'Date', priority: 2, render: (o) => <DateCell iso={o.created_at} /> },
    {
      key: 'total',
      header: 'Amount',
      priority: 1,
      align: 'end',
      nowrap: true,
      render: (o) => <span className="num">{formatMoney(o.total.amount, o.total.currency)}</span>,
    },
    {
      key: 'payment_status',
      header: 'Payment',
      mobileLabel: 'Payment status',
      priority: 1,
      render: (o) => (
        <span>
          <StatusChip kind="payment" status={o.payment_status} />
          {o.payment?.is_test && (
            <>
              {' '}
              <Badge tone="warning" size="sm">
                Test
              </Badge>
            </>
          )}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Order status',
      priority: 2,
      render: (o) => <StatusChip kind="order" status={o.status} />,
    },
  ]
}
