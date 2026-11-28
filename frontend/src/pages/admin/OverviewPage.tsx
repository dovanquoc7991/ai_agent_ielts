import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getAdminOverview, type OverviewRange } from '../../api'
import { StatusChip } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { Select } from '../../components/ui/fields'
import { formatMoney } from '../../components/ui/money'
import { Skeleton } from '../../components/ui/Skeleton'
import { paymentColumns } from '../../features/admin/columns'
import { adminKeys } from '../../features/admin/keys'
import { AdminPageHeader, AdminSeo } from '../../features/admin/ui'
import { Link } from 'react-router'
import '../pages.css'
import '../../features/account/account.css'

const RANGES: { value: OverviewRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
]

function StatCard({ label, value, hint, extra }: { label: string; value: string; hint?: string; extra?: ReactNode }) {
  return (
    <li className="stat" aria-label={`${label}: ${value}`}>
      <p className="stat__label">{label}</p>
      <p className="stat__value">{value}</p>
      {hint && <p className="stat__hint">{hint}</p>}
      {extra}
    </li>
  )
}


export default function AdminOverviewPage() {
  const [range, setRange] = useState<OverviewRange>('30d')
  const query = useQuery({
    queryKey: adminKeys.overview(range),
    queryFn: ({ signal }) => getAdminOverview(range, signal),
    staleTime: 30_000,
  })
  const o = query.data
  const money = (m: { amount: number; currency: string }) => formatMoney(m.amount, m.currency)

  return (
    <div className="stack">
      <AdminSeo title="Overview" />
      <AdminPageHeader
        title="Overview"
        actions={
          <Select
            label="Period"
            options={RANGES}
            value={range}
            onChange={(e) => setRange(e.target.value as OverviewRange)}
          />
        }
      />

      <section aria-label="Key figures">
        {query.isError ? (
          <ErrorState variant="inline" title="We couldn't load the figures" onRetry={() => void query.refetch()} retrying={query.isFetching} />
        ) : !o ? (
          <ul className="adm-stats" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i}>
                <Skeleton variant="stat" />
              </li>
            ))}
          </ul>
        ) : (
          <ul className="adm-stats">
            <StatCard label="Users" value={String(o.users.total)} hint={`${o.users.new_in_range} new in this period`} />
            <StatCard label="Active packages" value={String(o.packages.active)} hint={`${o.packages.total} in total`} />
            <StatCard label="Orders" value={String(o.orders.total)} hint="Created in this period" />
            <StatCard label="Revenue" value={money(o.revenue.net)} hint="Paid orders, after refunds" />
            <StatCard
              label="Pending payments"
              value={String(o.pending_payments.count)}
              hint={o.pending_payments.count > 0 ? money(o.pending_payments.amount) : undefined}
              extra={
                <Link to="/admin/payments?tab=review">
                  {o.pending_payments.count > 0 ? <StatusChip kind="payment" status="pending" /> : null} Review payments
                </Link>
              }
            />
          </ul>
        )}
      </section>

      <section aria-labelledby="recent-h" className="stack">
        <div className="acct-section-head">
          <h2 id="recent-h">Recent transactions</h2>
          <Button variant="link" to="/admin/payments">
            View all payments
          </Button>
        </div>
        <DataTable
          caption="Recent transactions"
          columns={paymentColumns()}
          rows={(o?.recent_transactions ?? []).slice(0, 5)}
          rowKey={(p) => p.id}
          loading={query.isPending}
          error={query.isError}
          onRetry={() => void query.refetch()}
          emptyState={
            <EmptyState
              title="No transactions yet"
              description="Payments will appear here once customers check out."
            />
          }
        />
      </section>
    </div>
  )
}
