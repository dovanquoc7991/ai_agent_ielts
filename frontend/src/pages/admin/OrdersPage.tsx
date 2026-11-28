import { useMemo } from 'react'
import { listAdminOrders } from '../../api'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { FilterBar, useListParams } from '../../features/account/FilterBar'
import { adminOrderColumns } from '../../features/admin/columns'
import { AdminPageHeader, AdminSeo, DateRangeFields, ResultCount, titleCase, useAdminList } from '../../features/admin/ui'
import '../pages.css'
import '../../features/account/account.css'

const opts = (values: string[]) => values.map((v) => ({ value: v, label: titleCase(v) }))

export default function AdminOrdersPage() {
  const { page, get, set, setPage } = useListParams()
  const params = {
    page,
    q: get('q') || undefined,
    status: get('status') || undefined,
    payment_status: get('payment_status') || undefined,
    from: get('from') || undefined,
    to: get('to') || undefined,
  }
  const query = useAdminList('orders', params, listAdminOrders)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta
  const filtering = Object.entries(params).some(([k, v]) => k !== 'page' && v !== undefined)
  const invalidRange = get('from') !== '' && get('to') !== '' && get('to') < get('from')

  return (
    <div className="stack">
      <AdminSeo title="Orders" />
      <AdminPageHeader title="Orders" />
      <FilterBar
        filters={[
          { key: 'status', label: 'Order status', options: opts(['PENDING', 'CONFIRMED', 'CANCELLED', 'REFUNDED']) },
          { key: 'payment_status', label: 'Payment status', options: opts(['PENDING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED']) },
        ]}
        searchKey="q"
        searchLabel="Search by order number, name or email"
        get={get}
        set={set}
      />
      <DateRangeFields from={get('from')} to={get('to')} onChange={(u) => set(u)} />
      <ResultCount total={meta?.total} loading={query.isPending} />
      <DataTable
        caption="Orders"
        columns={adminOrderColumns()}
        rows={invalidRange ? [] : rows}
        rowKey={(o) => o.id}
        loading={query.isPending && !invalidRange}
        error={query.isError && !invalidRange}
        onRetry={() => void query.refetch()}
        pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
        emptyState={
          filtering ? (
            <EmptyState
              title="No results"
              description="Try changing or clearing your filters."
              action={<Button onClick={() => set({ q: null, status: null, payment_status: null, from: null, to: null })}>Clear filters</Button>}
            />
          ) : (
            <EmptyState title="No orders yet" description="Orders appear here once customers check out." />
          )
        }
      />
    </div>
  )
}
