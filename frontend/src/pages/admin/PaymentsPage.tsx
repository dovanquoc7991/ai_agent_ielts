import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { failAdminPayment, listAdminPayments, type AdminPayment } from '../../api'
import { Button } from '../../components/ui/Button'
import { DataTable, type RowAction } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Modal } from '../../components/ui/Modal'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { formatMoney } from '../../components/ui/money'
import { FilterBar, useListParams } from '../../features/account/FilterBar'
import { paymentColumns } from '../../features/admin/columns'
import { reasonText } from '../../features/admin/reasons'
import { useAdminMutation } from '../../features/admin/useAdminMutation'
import { VerifyPaymentDialog } from '../../features/admin/VerifyPaymentDialog'
import { AdminPageHeader, AdminSeo, DateRangeFields, ReasonDialog, ResultCount, formatDateTime, titleCase, useAdminList } from '../../features/admin/ui'
import '../pages.css'
import '../../features/account/account.css'

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'review', label: 'Needs review' },
  { id: 'failed', label: 'Failed' },
]

type Dialog = { kind: 'verify' | 'fail' | 'failed-details'; payment: AdminPayment } | null

const isManualPending = (p: AdminPayment) => p.provider === 'manual' && p.status === 'PENDING'

export default function AdminPaymentsPage() {
  const { page, get, set, setPage } = useListParams()
  const navigate = useNavigate()
  const tab = TABS.some((t) => t.id === get('tab')) ? get('tab') : 'all'
  const params = {
    page,
    q: get('q') || undefined,
    status: tab === 'review' ? 'PENDING' : tab === 'failed' ? 'FAILED' : get('status') || undefined,
    provider: tab === 'review' ? 'manual' : get('provider') || undefined,
    from: get('from') || undefined,
    to: get('to') || undefined,
  }
  const query = useAdminList('payments', params, listAdminPayments)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta
  const [dialog, setDialog] = useState<Dialog>(null)
  const [failError, setFailError] = useState<string | undefined>()

  const fail = useAdminMutation((v: { id: string; reason: string }) => failAdminPayment(v.id, v.reason), {
    success: 'Payment marked as failed.',
    onSuccess: () => setDialog(null),
    onError: (err) => setFailError(reasonText(err)),
  })

  const actions = (p: AdminPayment): RowAction[] => {
    const list: RowAction[] = [{ label: 'View order', onSelect: () => navigate(`/admin/orders/${p.order_id}`) }]
    if (isManualPending(p)) {
      list.push({ label: 'Verify payment', onSelect: () => setDialog({ kind: 'verify', payment: p }) })
      list.push({ label: 'Mark as failed', destructive: true, onSelect: () => { setFailError(undefined); setDialog({ kind: 'fail', payment: p }) } })
    }
    if (p.status === 'FAILED') list.push({ label: 'Review failure', onSelect: () => setDialog({ kind: 'failed-details', payment: p }) })
    return list
  }

  const filtering = Object.entries(params).some(([k, v]) => k !== 'page' && v !== undefined)
  const dp = dialog?.payment

  return (
    <div className="stack">
      <AdminSeo title="Payments" />
      <AdminPageHeader title="Payments" />
      <Tabs tabs={TABS} value={tab} ariaLabel="Payment views" idPrefix="pay" onChange={(id) => set({ tab: id === 'all' ? null : id })} />
      <TabPanel idPrefix="pay" id={tab}>
        <div className="stack">
          <FilterBar
            filters={
              tab === 'all'
                ? [
                    { key: 'status', label: 'Status', options: ['PENDING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED'].map((v) => ({ value: v, label: titleCase(v) })) },
                    { key: 'provider', label: 'Method', options: [{ value: 'manual', label: 'Manual' }, { value: 'test', label: 'Test (not real)' }] },
                  ]
                : []
            }
            searchKey="q"
            searchLabel="Search reference, order or email"
            get={get}
            set={set}
          />
          <DateRangeFields from={get('from')} to={get('to')} onChange={(u) => set(u)} />
          <ResultCount total={meta?.total} loading={query.isPending} />
          <DataTable
            caption="Payments"
            columns={paymentColumns()}
            rows={rows}
            rowKey={(p) => p.id}
            rowActions={actions}
            loading={query.isPending}
            error={query.isError}
            onRetry={() => void query.refetch()}
            pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
            emptyState={
              tab === 'review' && !get('q') ? (
                <EmptyState title="Nothing to review" description="All manual payments are verified." />
              ) : filtering ? (
                <EmptyState
                  title="No results"
                  description="Try changing or clearing your filters."
                  action={<Button onClick={() => set({ q: null, status: null, provider: null, from: null, to: null })}>Clear filters</Button>}
                />
              ) : (
                <EmptyState title="No payments yet" description="Payments will appear here once customers check out." />
              )
            }
          />
        </div>
      </TabPanel>

      {dialog?.kind === 'verify' && dp && (
        <VerifyPaymentDialog
          target={{
            id: dp.id,
            orderNumber: dp.order_number,
            customer: dp.user?.email,
            amount: dp.amount,
            method: titleCase(dp.method),
          }}
          onClose={() => setDialog(null)}
        />
      )}
      <ReasonDialog
        open={dialog?.kind === 'fail'}
        title="Mark payment as failed?"
        description="The order stays unpaid and no access is granted. It can still be verified later."
        confirmLabel="Mark as failed"
        destructive
        reasonRequired
        reasonLabel="Reason"
        maxLength={255}
        loading={fail.isPending}
        error={failError}
        disabled={fail.throttle.locked}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => dp && fail.mutate({ id: dp.id, reason })}
      />
      <Modal
        open={dialog?.kind === 'failed-details'}
        onClose={() => setDialog(null)}
        title="Failed payment"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              Close
            </Button>
            {dp && <Button to={`/admin/orders/${dp.order_id}`}>View order</Button>}
          </>
        }
      >
        {dp && (
          <dl className="adm-dl">
            <dt>Order</dt>
            <dd>{dp.order_number}</dd>
            <dt>Amount</dt>
            <dd>{formatMoney(dp.amount.amount, dp.amount.currency)}</dd>
            <dt>Failed at</dt>
            <dd>{formatDateTime(dp.failed_at) || 'Unknown'}</dd>
            <dt>Reason</dt>
            <dd className="adm-code">{dp.failure_reason ?? 'No reason recorded'}</dd>
          </dl>
        )}
      </Modal>
    </div>
  )
}
