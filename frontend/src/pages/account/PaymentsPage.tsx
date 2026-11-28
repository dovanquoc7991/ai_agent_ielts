import { useMemo } from 'react'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { methodLabel, paymentColumns, titleCase } from '../../features/account/columns'
import { FilterBar, useListParams } from '../../features/account/FilterBar'
import { useAccountPayments } from '../../features/account/hooks'
import { Seo } from '../../seo'
import '../pages.css'
import '../../features/account/account.css'

const unique = (values: string[]) => Array.from(new Set(values)).sort()

export default function PaymentsPage() {
  const { page, get, set, setPage } = useListParams()
  const query = useAccountPayments(page)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta

  const status = get('status')
  const method = get('method')
  const q = get('q').toLowerCase()
  const filtering = status !== '' || method !== '' || q !== ''

  // The API pages payments without filter parameters, so filters narrow the rows on this page.
  const visible = useMemo(
    () =>
      rows.filter(
        (p) =>
          (status === '' || p.status.toLowerCase() === status.toLowerCase()) &&
          (method === '' || methodLabel(p) === method) &&
          (q === '' || p.id.toLowerCase().includes(q) || p.order_id.toLowerCase().includes(q)),
      ),
    [rows, status, method, q],
  )

  const statusOptions = unique(rows.map((p) => p.status)).map((v) => ({ value: v, label: titleCase(v) }))
  const methods = unique(rows.map((p) => methodLabel(p)))
  const methodOptions = methods.length > 1 ? methods.map((m) => ({ value: m, label: m })) : []
  const noPaymentsAtAll = !query.isPending && !query.isError && (meta?.total ?? rows.length) === 0 && !filtering
  const lastPage = meta?.last_page ?? 1
  const anyPendingManual = rows.some((p) => p.status.toUpperCase() === 'PENDING' && p.provider === 'manual')

  const clear = () => set({ status: null, method: null, q: null })

  return (
    <div className="stack">
      <Seo title="Payments" noindex canonicalPath={false} />
      <div className="acct-head">
        <h1>Payments</h1>
      </div>

      {!noPaymentsAtAll && !query.isError && (
        <FilterBar
          filters={[
            { key: 'status', label: 'Status', options: statusOptions },
            { key: 'method', label: 'Payment method', options: methodOptions },
          ]}
          searchKey="q"
          searchLabel="Search by transaction ID"
          get={get}
          set={set}
        />
      )}
      {filtering && lastPage > 1 && <p className="filters__note">Filters apply to the payments on this page.</p>}

      <p className="visually-hidden" role="status" aria-live="polite">
        {!query.isPending && filtering ? (visible.length === 0 ? 'No results' : `${visible.length} results`) : ''}
      </p>

      <div className={query.isPlaceholderData ? 'table-dim' : undefined} aria-busy={query.isFetching || undefined}>
        <DataTable
          caption="Payment history"
          columns={paymentColumns()}
          rows={visible}
          rowKey={(p) => p.id}
          loading={query.isPending}
          error={query.isError}
          onRetry={() => void query.refetch()}
          pagination={lastPage > 1 ? { page, pageCount: lastPage, onChange: setPage } : undefined}
          emptyState={
            filtering ? (
              <EmptyState
                title="No payments match your filters"
                description="Try removing a filter or searching a different term."
                action={<Button onClick={clear}>Clear filters</Button>}
              />
            ) : (
              <EmptyState title="No payments yet" description="Payments for your orders will appear here." />
            )
          }
        />
      </div>
      {anyPendingManual && (
        <p className="filters__note">Bank transfer payments stay pending until we confirm them.</p>
      )}
    </div>
  )
}
