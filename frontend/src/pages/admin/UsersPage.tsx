import { useMemo } from 'react'
import { Link } from 'react-router'

import { listAdminUsers, type AdminUser } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { UserStatusChip } from '../../features/admin/columns'
import { Button } from '../../components/ui/Button'
import { DataTable, type DataColumn } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { FilterBar, useListParams } from '../../features/account/FilterBar'
import { DateRangeFields, AdminPageHeader, AdminSeo, ResultCount, formatDateTime, useAdminList } from '../../features/admin/ui'
import '../pages.css'
import '../../features/account/account.css'


export default function AdminUsersPage() {
  const { page, get, set, setPage } = useListParams()
  const params = {
    page,
    q: get('q') || undefined,
    role: get('role') || undefined,
    status: get('status') || undefined,
    verified: get('verified') || undefined,
    from: get('from') || undefined,
    to: get('to') || undefined,
  }
  const query = useAdminList('users', params, listAdminUsers)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta
  const filtering = Object.values(params).some((v, i) => i > 0 && v !== undefined)

  const columns: DataColumn<AdminUser>[] = [
    {
      key: 'name',
      header: 'Name',
      priority: 1,
      isPrimary: true,
      render: (u) => (
        <Link to={`/admin/users/${u.id}`}>
          {u.name}
          <span className="muted-line">{u.email}</span>
        </Link>
      ),
    },
    { key: 'role', header: 'Role', priority: 2, render: (u) => <Badge tone={u.role === 'ADMIN' ? 'accent' : 'neutral'}>{u.role === 'ADMIN' ? 'Admin' : 'Customer'}</Badge> },
    { key: 'status', header: 'Status', priority: 1, render: (u) => <UserStatusChip status={u.status} /> },
    { key: 'orders_count', header: 'Orders', priority: 3, align: 'end' },
    { key: 'created_at', header: 'Joined', priority: 3, render: (u) => formatDateTime(u.created_at) },
  ]

  return (
    <div className="stack">
      <AdminSeo title="Users" />
      <AdminPageHeader title="Users" />
      <FilterBar
        filters={[
          { key: 'role', label: 'Role', options: [{ value: 'CUSTOMER', label: 'Customer' }, { value: 'ADMIN', label: 'Admin' }] },
          { key: 'status', label: 'Status', options: [{ value: 'ACTIVE', label: 'Active' }, { value: 'SUSPENDED', label: 'Suspended' }] },
          { key: 'verified', label: 'Email', options: [{ value: '1', label: 'Verified' }, { value: '0', label: 'Not verified' }] },
        ]}
        searchKey="q"
        searchLabel="Search by name or email"
        get={get}
        set={set}
      />
      <DateRangeFields from={get('from')} to={get('to')} onChange={(u) => set(u)} />
      <ResultCount total={meta?.total} loading={query.isPending} />
      <DataTable
        caption="Users"
        columns={columns}
        rows={rows}
        rowKey={(u) => u.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
        emptyState={
          filtering ? (
            <EmptyState
              title="No results"
              description="Try changing or clearing your filters."
              action={<Button onClick={() => set({ q: null, role: null, status: null, verified: null, from: null, to: null })}>Clear filters</Button>}
            />
          ) : (
            <EmptyState title="No users yet" description="Accounts appear here once people register." />
          )
        }
      />
    </div>
  )
}
