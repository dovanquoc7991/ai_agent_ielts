import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  archiveAdminPackage,
  listAdminPackages,
  restoreAdminPackage,
  updateAdminPackage,
  type AdminPackage,
} from '../../api'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { DataTable, type DataColumn, type RowAction } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Star } from 'lucide-react'
import { StatusChip } from '../../components/ui/Badge'
import { Tabs, TabPanel } from '../../components/ui/Tabs'
import { useToast } from '../../components/ui'
import { formatMoney } from '../../components/ui/money'
import { formatValidity, typeLabel } from '../../components/ui/packageFormat'
import { FilterBar, useListParams } from '../../features/account/FilterBar'
import { TYPE_OPTIONS } from '../../features/admin/packageForm'
import { useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, ResultCount, formatDateTime, useAdminList } from '../../features/admin/ui'
import '../pages.css'
import '../../features/account/account.css'

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'DRAFT', label: 'Draft' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'INACTIVE', label: 'Inactive' },
  { id: 'archived', label: 'Archived' },
]

const SORTS = [
  { value: 'display_order', label: 'Display order' },
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'name', label: 'Name' },
]

type Confirm = { kind: 'archive' | 'restore' | 'deactivate'; pkg: AdminPackage } | null

export default function AdminPackagesPage() {
  const { page, get, set, setPage } = useListParams()
  const toast = useToast()
  const navigate = useNavigate()
  const tab = TABS.some((t) => t.id === get('status')) ? get('status') : 'all'
  const q = get('q')
  const params = {
    page,
    q: q || undefined,
    type: get('type') || undefined,
    sort: get('sort') || undefined,
    status: tab === 'all' || tab === 'archived' ? undefined : tab,
    archived: tab === 'archived' ? 'only' : 'none',
  }
  const query = useAdminList('packages', params, listAdminPackages)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const [confirm, setConfirm] = useState<Confirm>(null)
  // Failures keep the shared error toast (no hook-level onError); the dialog just closes.
  const closeOnError = { onError: () => setConfirm(null) }

  const restore = useAdminMutation((id: number) => restoreAdminPackage(id), {
    public: true,
    success: 'Package restored.',
    onSuccess: () => setConfirm(null),
  })
  const archive = useAdminMutation((p: AdminPackage) => archiveAdminPackage(p.id).then(() => p), {
    public: true,
    onSuccess: (p) => {
      setConfirm(null)
      toast.success('Package archived.', {
        action: { label: 'Undo', onClick: () => restore.mutate(p.id) },
      })
    },
  })
  const patch = useAdminMutation((v: { id: number; body: Parameters<typeof updateAdminPackage>[1]; msg: string }) => updateAdminPackage(v.id, v.body).then(() => v.msg), {
    public: true,
    success: (msg) => msg,
    onSuccess: () => setConfirm(null),
  })

  const columns: DataColumn<AdminPackage>[] = [
    {
      key: 'name',
      header: 'Name',
      priority: 1,
      isPrimary: true,
      render: (p) => (
        <Link to={`/admin/packages/${p.id}`}>
          {p.name}
          {p.is_featured && (
            <>
              {' '}
              <Star size={14} aria-hidden="true" />
              <span className="visually-hidden"> Featured</span>
            </>
          )}
        </Link>
      ),
    },
    { key: 'type', header: 'Type', priority: 2, render: (p) => typeLabel(p.type) },
    {
      key: 'price',
      header: 'Price',
      priority: 1,
      align: 'end',
      render: (p) => (
        <>
          {formatMoney(p.price.amount, p.price.currency)}
          {p.original_price && (
            <>
              <br />
              <s className="adm-note">{formatMoney(p.original_price.amount, p.original_price.currency)}</s>
            </>
          )}
        </>
      ),
    },
    { key: 'tests', header: 'Tests', priority: 2, render: (p) => (p.unlimited_tests ? 'Unlimited' : (p.tests_total ?? '')) },
    { key: 'validity', header: 'Validity', priority: 3, render: (p) => formatValidity(p.validity).replace('Valid for ', '') },
    {
      key: 'status',
      header: 'Status',
      priority: 1,
      render: (p) => <StatusChip kind="package" status={p.archived_at ? 'archived' : p.status} />,
    },
    { key: 'display_order', header: 'Order', priority: 3, render: (p) => p.display_order },
    { key: 'updated_at', header: 'Updated', priority: 3, render: (p) => formatDateTime(p.updated_at) },
  ]

  const actions = (p: AdminPackage): RowAction[] => {
    if (p.archived_at) return [{ label: 'Restore', onSelect: () => setConfirm({ kind: 'restore', pkg: p }) }]
    const list: RowAction[] = [
      { label: 'Edit', onSelect: () => navigate(`/admin/packages/${p.id}`) },
      {
        label: p.is_featured ? 'Remove featured' : 'Mark featured',
        onSelect: () =>
          patch.mutate({ id: p.id, body: { is_featured: !p.is_featured }, msg: p.is_featured ? 'Featured removed.' : 'Marked as featured.' }),
      },
    ]
    list.push(
      p.status === 'ACTIVE'
        ? { label: 'Deactivate', onSelect: () => setConfirm({ kind: 'deactivate', pkg: p }) }
        : { label: 'Activate', onSelect: () => patch.mutate({ id: p.id, body: { status: 'ACTIVE' }, msg: 'Package activated.' }) },
    )
    list.push({ label: 'Archive', destructive: true, onSelect: () => setConfirm({ kind: 'archive', pkg: p }) })
    return list
  }

  const filtering = q !== '' || get('type') !== ''
  const meta = query.data?.meta
  const lastPage = meta?.last_page ?? 1
  const empty = !query.isPending && (meta?.total ?? rows.length) === 0

  return (
    <div className="stack">
      <AdminSeo title="Packages" />
      <AdminPageHeader title="Packages" actions={<Button to="/admin/packages/new">Create package</Button>} />
      <Tabs
        tabs={TABS}
        value={tab}
        ariaLabel="Package status"
        idPrefix="pkgs"
        onChange={(id) => set({ status: id === 'all' ? null : id })}
      />
      <TabPanel idPrefix="pkgs" id={tab}>
        <div className="stack">
          <FilterBar
            filters={[
              { key: 'type', label: 'Type', options: TYPE_OPTIONS.map((t) => ({ value: t.value, label: t.label })) },
              { key: 'sort', label: 'Sort', options: SORTS },
            ]}
            searchKey="q"
            searchLabel="Search packages"
            get={get}
            set={set}
          />
          <ResultCount total={meta?.total} loading={query.isPending} />
          <DataTable
            caption="Packages"
            columns={columns}
            rows={rows}
            rowKey={(p) => p.id}
            rowActions={actions}
            loading={query.isPending}
            error={query.isError}
            onRetry={() => void query.refetch()}
            pagination={lastPage > 1 ? { page, pageCount: lastPage, onChange: setPage } : undefined}
            emptyState={
              empty && !filtering && tab === 'all' ? (
                <EmptyState
                  title="No packages yet"
                  description="Create your first package to start selling."
                  action={<Button to="/admin/packages/new">Create package</Button>}
                />
              ) : (
                <EmptyState
                  title="No results"
                  description="Try changing or clearing your filters."
                  action={
                    <Button onClick={() => set({ type: null, q: null, sort: null, status: null })}>Clear filters</Button>
                  }
                />
              )
            }
          />
        </div>
      </TabPanel>

      <ConfirmDialog
        open={confirm?.kind === 'archive'}
        title="Archive this package?"
        description="It will no longer appear on the site or be available to buy. Existing orders and customer access are not affected."
        confirmLabel="Archive"
        destructive
        loading={archive.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && archive.mutate(confirm.pkg, closeOnError)}
      />
      <ConfirmDialog
        open={confirm?.kind === 'restore'}
        title="Restore this package?"
        description="It returns as it was before archiving. Check its status before selling."
        confirmLabel="Restore"
        loading={restore.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && restore.mutate(confirm.pkg.id, closeOnError)}
      />
      <ConfirmDialog
        open={confirm?.kind === 'deactivate'}
        title="Deactivate this package?"
        description="Hidden from the site until you activate it again."
        confirmLabel="Deactivate"
        loading={patch.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && patch.mutate({ id: confirm.pkg.id, body: { status: 'INACTIVE' }, msg: 'Package deactivated.' }, closeOnError)}
      />
    </div>
  )
}
