import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { listAdminSchedule, type AdminScheduleRow, type AdminScheduleType } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable, type DataColumn, type RowAction } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Select } from '../../components/ui/fields'
import { useListParams } from '../../features/account/FilterBar'
import { AdminPageHeader, AdminSeo, ResultCount, formatDateTime, titleCase, useAdminList } from '../../features/admin/ui'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'
import '../../features/account/account.css'
import '../../features/admin/admin.css'

const TYPES: readonly AdminScheduleType[] = ['EXAM', 'COURSE', 'EVENT']
/** Same colours as the learner calendar: exam accent, course success, event warning. */
const TYPE_TONE = { EXAM: 'accent', COURSE: 'success', EVENT: 'warning' } as const
const STATUS_TONE: Record<string, 'success' | 'neutral' | 'warning' | 'info'> = {
  ACTIVE: 'success',
  PUBLISHED: 'success',
  OPEN: 'success',
  UPCOMING: 'info',
  DRAFT: 'neutral',
  CANCELLED: 'warning',
  CLOSED: 'neutral',
  ARCHIVED: 'neutral',
}

const editPath = (row: Pick<AdminScheduleRow, 'type' | 'id'>) => `/admin/schedule/${row.type.toLowerCase()}/${row.id}`

/** Scheduled exams, courses and events in one list (GET /admin/schedule), newest start first. */
export default function AdminSchedulePage() {
  const { t } = useT()
  const navigate = useNavigate()
  const { page, get, set, setPage } = useListParams()
  const type = TYPES.find((v) => v === get('type'))
  const params = { page, type }
  const query = useAdminList('schedule', params, listAdminSchedule)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta

  const range = (r: AdminScheduleRow) => {
    if (!r.starts_at && !r.ends_at) return t('adminSchedule.list.noTime')
    const start = formatDateTime(r.starts_at) || t('adminSchedule.list.anyTime')
    return r.ends_at ? `${start} – ${formatDateTime(r.ends_at)}` : start
  }

  const columns: DataColumn<AdminScheduleRow>[] = [
    {
      key: 'type',
      header: t('adminSchedule.list.type'),
      priority: 1,
      render: (r) => (
        <Badge tone={TYPE_TONE[r.type]} size="md">
          {t(`adminSchedule.types.${r.type}`)}
        </Badge>
      ),
    },
    {
      key: 'title',
      header: t('adminSchedule.list.title'),
      priority: 1,
      isPrimary: true,
      render: (r) => <Link to={editPath(r)}>{r.title}</Link>,
    },
    { key: 'time', header: t('adminSchedule.list.time'), priority: 2, render: range },
    {
      key: 'status',
      header: t('adminSchedule.list.status'),
      priority: 1,
      render: (r) => (
        <Badge tone={STATUS_TONE[r.status] ?? 'neutral'} size="md">
          {titleCase(r.status)}
        </Badge>
      ),
    },
  ]
  const actions = (r: AdminScheduleRow): RowAction[] => [{ label: t('adminSchedule.list.edit'), onSelect: () => navigate(editPath(r)) }]

  return (
    <div className="stack">
      <AdminSeo title={t('adminSchedule.title')} />
      <AdminPageHeader title={t('adminSchedule.title')} actions={<Button to="/admin/schedule/new?type=event">{t('adminSchedule.add')}</Button>} />
      <div className="filters">
        <Select
          label={t('adminSchedule.list.type')}
          fieldClassName="filters__field"
          options={[{ value: 'all', label: t('adminSchedule.list.allTypes') }, ...TYPES.map((v) => ({ value: v, label: t(`adminSchedule.types.${v}`) }))]}
          value={type ?? 'all'}
          onChange={(e) => set({ type: e.target.value === 'all' ? null : e.target.value })}
        />
      </div>
      <ResultCount total={meta?.total} loading={query.isPending} />
      <DataTable
        caption={t('adminSchedule.list.caption')}
        columns={columns}
        rows={rows}
        rowKey={(r) => `${r.type}:${r.id}`}
        rowActions={actions}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
        emptyState={
          type ? (
            <EmptyState
              art="search"
              title={t('adminSchedule.list.noResults')}
              description={t('adminSchedule.list.noResultsText')}
              action={<Button onClick={() => set({ type: null })}>{t('common.clearFilters')}</Button>}
            />
          ) : (
            <EmptyState
              art="calendar"
              title={t('adminSchedule.list.empty')}
              description={t('adminSchedule.list.emptyText')}
              action={<Button to="/admin/schedule/new?type=event">{t('adminSchedule.add')}</Button>}
            />
          )
        }
      />
    </div>
  )
}
