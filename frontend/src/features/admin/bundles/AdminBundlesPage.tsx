import { Link } from 'react-router'
import { listAdminBundles, type AdminBundle, type BundleStatus } from '../../../api'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { useT } from '../../../i18n/i18nContext'
import { FilterBar, useListParams } from '../../account/FilterBar'
import { countLines, daysLabel } from '../../bundles/format'
import { AdminPageHeader, AdminSeo, ResultCount, useAdminList } from '../ui'
import '../../bundles/bundles.css'
import '../../../pages/pages.css'

const STATUSES: BundleStatus[] = ['DRAFT', 'PUBLISHED', 'ARCHIVED']
const STATUS_TONE = { DRAFT: 'neutral', PUBLISHED: 'success', ARCHIVED: 'warning' } as const

/** Admin list of test bundles ("gói đề"): price, duration, test counts and active learners. */
export default function AdminBundlesPage() {
  const { t, formatMoney } = useT()
  const { page, get, set, setPage } = useListParams()
  const params = { page, q: get('q') || undefined, status: get('status') || undefined }
  const query = useAdminList('bundles', params, listAdminBundles)
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1
  const filtering = Boolean(params.q || params.status)

  const columns: DataColumn<AdminBundle>[] = [
    {
      key: 'title',
      header: t('bundles.admin.col.title'),
      priority: 1,
      isPrimary: true,
      render: (b) => <Link to={`/admin/bundles/${b.id}`}>{b.title_en || b.title_vi}</Link>,
    },
    {
      key: 'status',
      header: t('bundles.admin.col.status'),
      priority: 1,
      render: (b) => <Badge tone={STATUS_TONE[b.status]}>{t(`bundles.status.${b.status}`)}</Badge>,
    },
    {
      key: 'price',
      header: t('bundles.admin.col.price'),
      priority: 1,
      render: (b) => (b.is_trial ? <Badge tone="success">{t('bundles.freeTrial')}</Badge> : formatMoney(b.price_amount, b.currency)),
    },
    { key: 'days', header: t('bundles.admin.col.days'), priority: 2, render: (b) => daysLabel(t, b.validity_days) },
    {
      key: 'tests',
      header: t('bundles.admin.col.tests'),
      priority: 2,
      render: (b) => (
        <ul className="bd-groups">
          {countLines(t, b.counts.total, b.counts).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ),
    },
    { key: 'learners', header: t('bundles.admin.col.learners'), priority: 2, align: 'end', render: (b) => b.learners_active },
  ]

  return (
    <div className="stack">
      <AdminSeo title={t('bundles.admin.seoTitle')} />
      <AdminPageHeader
        title={t('bundles.admin.title')}
        description={t('bundles.admin.description')}
        actions={<Button to="/admin/bundles/new">{t('bundles.admin.create')}</Button>}
      />
      <FilterBar
        filters={[{ key: 'status', label: t('bundles.admin.col.status'), options: STATUSES.map((s) => ({ value: s, label: t(`bundles.status.${s}`) })) }]}
        searchKey="q"
        searchLabel={t('bundles.admin.search')}
        get={get}
        set={set}
      />
      <ResultCount total={query.data?.meta.total} loading={query.isPending} />
      <DataTable
        caption={t('bundles.admin.title')}
        columns={columns}
        rows={rows}
        rowKey={(b) => b.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={lastPage > 1 ? { page, pageCount: lastPage, onChange: setPage } : undefined}
        emptyState={
          <EmptyState
            art={filtering ? 'search' : 'exams'}
            title={filtering ? t('bank.list.noResults') : t('bundles.admin.empty')}
            description={filtering ? t('bank.list.noResultsHint') : t('bundles.admin.emptyHint')}
            action={!filtering ? <Button to="/admin/bundles/new">{t('bundles.admin.create')}</Button> : undefined}
          />
        }
      />
    </div>
  )
}
