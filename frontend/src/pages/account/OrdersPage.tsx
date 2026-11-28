import { useMemo } from 'react'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { orderColumns, orderPackageLabel, titleCase } from '../../features/account/columns'
import { FilterBar, useListParams } from '../../features/account/FilterBar'
import { ORDER_STATUSES, parseOrderStatus, useAccountOrders } from '../../features/account/hooks'
import { Seo } from '../../seo'
import '../pages.css'
import '../../features/account/account.css'

const unique = (values: string[]) => Array.from(new Set(values)).sort()

export default function OrdersPage() {
  const { page, get, set, setPage } = useListParams()
  const status = get('status')
  const statusFilter = parseOrderStatus(status)
  const query = useAccountOrders(page, statusFilter)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta

  const paymentStatus = get('payment_status')
  const q = get('q').toLowerCase()
  const filtering = status !== '' || paymentStatus !== '' || q !== ''

  // Order status is filtered by the API (?status=); payment status and search narrow the rows on this page.
  const visible = useMemo(
    () =>
      rows.filter(
        (o) =>
          (paymentStatus === '' || o.payment_status.toLowerCase() === paymentStatus.toLowerCase()) &&
          (q === '' || o.id.toLowerCase().includes(q) || (o.number ?? '').toLowerCase().includes(q) || orderPackageLabel(o).toLowerCase().includes(q)),
      ),
    [rows, paymentStatus, q],
  )

  const statusOptions = ORDER_STATUSES.map((v) => ({ value: v, label: titleCase(v) }))
  const paymentOptions = unique(rows.map((o) => o.payment_status)).map((v) => ({ value: v, label: titleCase(v) }))
  const noOrdersAtAll = !query.isPending && !query.isError && (meta?.total ?? rows.length) === 0 && !filtering
  const lastPage = meta?.last_page ?? 1

  const clear = () => set({ status: null, payment_status: null, q: null })

  return (
    <div className="stack">
      <Seo title="Orders" noindex canonicalPath={false} />
      <div className="acct-head">
        <h1>Orders</h1>
      </div>

      {!noOrdersAtAll && !query.isError && (
        <FilterBar
          filters={[
            { key: 'status', label: 'Order status', options: statusOptions },
            { key: 'payment_status', label: 'Payment status', options: paymentOptions },
          ]}
          searchKey="q"
          searchLabel="Search by order ID"
          get={get}
          set={set}
        />
      )}
      {(paymentStatus !== '' || q !== '') && lastPage > 1 && (
        <p className="filters__note">Payment and search filters apply to the orders on this page.</p>
      )}

      <p className="visually-hidden" role="status" aria-live="polite">
        {!query.isPending && filtering ? (visible.length === 0 ? 'No results' : `${visible.length} results`) : ''}
      </p>

      <div className={query.isPlaceholderData ? 'table-dim' : undefined} aria-busy={query.isFetching || undefined}>
        <DataTable
          caption="Order history"
          columns={orderColumns()}
          rows={visible}
          rowKey={(o) => o.id}
          loading={query.isPending}
          error={query.isError}
          onRetry={() => void query.refetch()}
          pagination={lastPage > 1 ? { page, pageCount: lastPage, onChange: setPage } : undefined}
          emptyState={
            filtering ? (
              <EmptyState
                title="No orders match your filters"
                description="Try removing a filter or searching a different term."
                action={<Button onClick={clear}>Clear filters</Button>}
              />
            ) : (
              <EmptyState
                title="No orders yet"
                description="When you buy a package, it will appear here."
                action={<Button to="/packages">Explore packages</Button>}
              />
            )
          }
        />
      </div>
    </div>
  )
}
