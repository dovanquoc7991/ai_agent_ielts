import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { deleteAdminCoupon, listAdminCoupons, updateAdminCoupon, type AdminCoupon } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { DataTable, type DataColumn, type RowAction } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { useToast } from '../../components/ui'
import { formatMoney } from '../../components/ui/money'
import { FilterBar, useListParams } from '../../features/account/FilterBar'
import { reasonText } from '../../features/admin/reasons'
import { useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, ResultCount, formatDateTime, titleCase, useAdminList } from '../../features/admin/ui'
import { usePublicSettings } from '../../api'
import '../pages.css'
import '../../features/account/account.css'

const STATE_TONE = { active: 'success', disabled: 'neutral', scheduled: 'info', expired: 'neutral', exhausted: 'neutral' } as const

export default function AdminCouponsPage() {
  const { page, get, set, setPage } = useListParams()
  const navigate = useNavigate()
  const toast = useToast()
  const settings = usePublicSettings()
  const currency = typeof settings.data?.currency === 'string' && settings.data.currency ? settings.data.currency : 'USD'
  const params = {
    page,
    q: get('q') || undefined,
    state: get('state') || undefined,
    discount_type: get('discount_type') || undefined,
  }
  const query = useAdminList('coupons', params, listAdminCoupons)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta
  const [toDelete, setToDelete] = useState<AdminCoupon | null>(null)
  const [error, setError] = useState<string | null>(null)

  const toggle = useAdminMutation((v: { coupon: AdminCoupon; enable: boolean }) => updateAdminCoupon(v.coupon.id, { is_active: v.enable }).then(() => v), {
    onSuccess: (v) =>
      toast.success(v.enable ? 'Coupon enabled.' : 'Coupon disabled.', {
        action: { label: 'Undo', onClick: () => toggle.mutate({ coupon: v.coupon, enable: !v.enable }) },
      }),
  })
  const remove = useAdminMutation((c: AdminCoupon) => deleteAdminCoupon(c.id), {
    success: 'Coupon deleted.',
    onSuccess: () => setToDelete(null),
    onError: (err) => {
      setToDelete(null)
      setError(reasonText(err) ?? null)
    },
  })

  const columns: DataColumn<AdminCoupon>[] = [
    {
      key: 'code',
      header: 'Code',
      priority: 1,
      isPrimary: true,
      render: (c) => (
        <Link to={`/admin/coupons/${c.id}`} className="mono">
          {c.code}
        </Link>
      ),
    },
    {
      key: 'discount',
      header: 'Discount',
      priority: 1,
      render: (c) => (c.discount_type === 'PERCENT' ? `${c.discount_value}%` : formatMoney(c.discount_value, currency)),
    },
    {
      key: 'valid',
      header: 'Valid',
      priority: 2,
      render: (c) => (c.starts_at || c.ends_at ? `${formatDateTime(c.starts_at) || 'Any time'} to ${formatDateTime(c.ends_at) || 'no end'}` : 'Always'),
    },
    {
      key: 'usage',
      header: 'Usage',
      priority: 2,
      render: (c) => `${c.usage.times_redeemed} / ${c.usage_limit_total ?? 'unlimited'}`,
    },
    { key: 'state', header: 'Status', priority: 1, render: (c) => <Badge tone={STATE_TONE[c.state] ?? 'neutral'} size="md">{titleCase(c.state)}</Badge> },
  ]

  const actions = (c: AdminCoupon): RowAction[] => {
    const list: RowAction[] = [
      { label: 'Edit', onSelect: () => navigate(`/admin/coupons/${c.id}`) },
      { label: c.is_active ? 'Disable' : 'Enable', onSelect: () => toggle.mutate({ coupon: c, enable: !c.is_active }) },
    ]
    list.push({ label: 'Delete', destructive: true, onSelect: () => { setError(null); setToDelete(c) } })
    return list
  }
  const filtering = Object.entries(params).some(([k, v]) => k !== 'page' && v !== undefined)

  return (
    <div className="stack">
      <AdminSeo title="Coupons" />
      <AdminPageHeader title="Coupons" actions={<Button to="/admin/coupons/new">Create coupon</Button>} />
      <FilterBar
        filters={[
          { key: 'state', label: 'Status', options: ['active', 'disabled', 'scheduled', 'expired', 'exhausted'].map((v) => ({ value: v, label: titleCase(v) })) },
          { key: 'discount_type', label: 'Type', options: [{ value: 'PERCENT', label: 'Percent' }, { value: 'FIXED', label: 'Fixed amount' }] },
        ]}
        searchKey="q"
        searchLabel="Search codes"
        get={get}
        set={set}
      />
      <FormAlert message={error} />
      <ResultCount total={meta?.total} loading={query.isPending} />
      <DataTable
        caption="Coupons"
        columns={columns}
        rows={rows}
        rowKey={(c) => c.id}
        rowActions={actions}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
        emptyState={
          filtering ? (
            <EmptyState
              title="No results"
              description="Try changing or clearing your filters."
              action={<Button onClick={() => set({ q: null, state: null, discount_type: null })}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              title="No coupons yet"
              description="Create a code to offer discounts."
              action={<Button to="/admin/coupons/new">Create coupon</Button>}
            />
          )
        }
      />
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this coupon?"
        description={
          toDelete && toDelete.usage.times_redeemed > 0
            ? 'This coupon has been used and cannot be deleted. Disable it instead.'
            : 'It has never been used. This cannot be undone.'
        }
        confirmLabel="Delete coupon"
        destructive
        loading={remove.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
      />
    </div>
  )
}
