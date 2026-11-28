import { useMemo } from 'react'
import { listAuditLogs, type AdminAuditLog } from '../../api'
import { Button } from '../../components/ui/Button'
import { DataTable, type DataColumn } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { FilterBar, useListParams } from '../../features/account/FilterBar'
import { DiffView } from '../../features/admin/DiffView'
import { AdminPageHeader, AdminSeo, DateRangeFields, ResultCount, formatDateTime, useAdminList } from '../../features/admin/ui'
import '../pages.css'
import '../../features/account/account.css'

const FAMILIES = ['package', 'order', 'payment', 'user', 'coupon', 'settings', 'faq', 'contact_message', 'auth', 'authz']
const SUBJECTS = ['Package', 'Order', 'Payment', 'User', 'CouponCode', 'WebsiteSetting', 'Faq', 'ContactMessage']

export default function AdminAuditPage() {
  const { page, get, set, setPage } = useListParams()
  const params = {
    page,
    action: get('action') || undefined,
    subject_type: get('subject_type') || undefined,
    actor_id: get('actor_id') || undefined,
    request_id: get('q') || undefined,
    from: get('from') || undefined,
    to: get('to') || undefined,
  }
  const query = useAdminList('audit', params, listAuditLogs)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta
  const filtering = Object.entries(params).some(([k, v]) => k !== 'page' && v !== undefined)

  const columns: DataColumn<AdminAuditLog>[] = [
    { key: 'created_at', header: 'Time', priority: 1, isPrimary: true, render: (l) => formatDateTime(l.created_at) },
    { key: 'actor', header: 'Actor', priority: 1, render: (l) => l.actor?.email ?? 'System' },
    { key: 'action', header: 'Action', priority: 1, render: (l) => <span className="adm-code">{l.action}</span> },
    {
      key: 'subject',
      header: 'Target',
      priority: 2,
      render: (l) => (l.subject?.type ? `${l.subject.type}${l.subject.id !== null ? ` #${l.subject.id}` : ''}` : ''),
    },
    { key: 'ip_address', header: 'IP', priority: 3, render: (l) => <span className="adm-code">{l.ip_address ?? ''}</span> },
    {
      key: 'changes',
      header: 'Changes',
      priority: 1,
      render: (l) =>
        l.before || l.after ? (
          <details>
            <summary>Show changes</summary>
            <DiffView log={l} />
          </details>
        ) : (
          <span className="adm-note">None recorded</span>
        ),
    },
  ]

  return (
    <div className="stack">
      <AdminSeo title="Audit log" />
      <AdminPageHeader title="Audit log" description="Read-only record of admin and security actions. Secrets are redacted by the server." />
      <FilterBar
        filters={[
          { key: 'action', label: 'Action', options: FAMILIES.map((f) => ({ value: `${f}.*`, label: `${f}.*` })) },
          { key: 'subject_type', label: 'Target type', options: SUBJECTS.map((s) => ({ value: s, label: s })) },
        ]}
        searchKey="q"
        searchLabel="Request ID"
        get={get}
        set={set}
      />
      <DateRangeFields from={get('from')} to={get('to')} onChange={(u) => set(u)} />
      <ResultCount total={meta?.total} loading={query.isPending} />
      <DataTable
        caption="Audit log"
        columns={columns}
        rows={rows}
        rowKey={(l) => l.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
        emptyState={
          filtering ? (
            <EmptyState
              title="No results"
              description="Try changing or clearing your filters."
              action={<Button onClick={() => set({ action: null, subject_type: null, q: null, from: null, to: null })}>Clear filters</Button>}
            />
          ) : (
            <EmptyState title="No activity yet" description="Admin actions will be recorded here." />
          )
        }
      />
    </div>
  )
}
