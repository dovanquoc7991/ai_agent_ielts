import { Link } from 'react-router'
import { listWritingQueue, type AdminWritingQueueRow, type WritingQueueFilter } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { DataTable, type DataColumn } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Tabs, panelId, tabId } from '../../components/ui/Tabs'
import { useListParams } from '../../features/account/FilterBar'
import { AdminPageHeader, AdminSeo, ResultCount, formatDateTime, useAdminList } from '../../features/admin/ui'
import { QUESTION_TYPE_KEY } from '../../features/exams/labels'
import { bandText } from '../../features/dashboard/format'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

const FILTERS: WritingQueueFilter[] = ['pending', 'failed', 'ai_done', 'verified']
const TABS = 'adm-writing'
const parseFilter = (v: string): WritingQueueFilter => FILTERS.find((f) => f === v) ?? 'pending'

/** Estimate, Verified, failed or waiting: one badge per row, the text carries the state (not the colour alone). */
function RowStatus({ row }: { row: AdminWritingQueueRow }) {
  const { t } = useT()
  if (row.source === 'EXAMINER' && row.status === 'VERIFIED') return <Badge tone="success">{t('adminWriting.verified')}</Badge>
  if (row.source === 'EXAMINER') return <Badge tone="neutral">{t('adminWriting.filters.pending')}</Badge>
  if (row.evaluation_status === 'FAILED') return <Badge tone="error">{t('adminWriting.failedValue', { code: row.error_code ?? '-' })}</Badge>
  return <Badge tone="warning">{t('adminWriting.estimate')}</Badge>
}

/** ADMIN-only queue of Writing submissions (pending, AI failed, AI estimated, verified). */
export default function AdminWritingQueuePage() {
  const { t } = useT()
  const { page, get, set, setPage } = useListParams()
  const filter = parseFilter(get('filter'))
  const query = useAdminList('writing-queue', { filter, page }, listWritingQueue)
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1

  const columns: DataColumn<AdminWritingQueueRow>[] = [
    {
      key: 'student',
      header: t('adminWriting.cols.student'),
      priority: 1,
      isPrimary: true,
      render: (r) => <Link to={`/admin/writing/${encodeURIComponent(r.id)}`}>{r.student.name}</Link>,
    },
    { key: 'exam', header: t('adminWriting.cols.exam'), priority: 2, render: (r) => r.exam_title },
    { key: 'task', header: t('adminWriting.cols.task'), priority: 2, render: (r) => t(QUESTION_TYPE_KEY[r.task_type]) },
    { key: 'words', header: t('adminWriting.cols.words'), priority: 3, render: (r) => r.word_count },
    { key: 'status', header: t('adminWriting.cols.status'), priority: 1, render: (r) => <RowStatus row={r} /> },
    { key: 'band', header: t('adminWriting.cols.band'), priority: 2, render: (r) => (r.band === null ? '' : bandText(r.band)) },
    { key: 'submitted', header: t('adminWriting.cols.submitted'), priority: 3, render: (r) => formatDateTime(r.submitted_at ?? r.created_at) },
  ]

  return (
    <div className="stack">
      <AdminSeo title={t('adminWriting.title')} />
      <AdminPageHeader title={t('adminWriting.title')} description={t('adminWriting.description')} />
      <Tabs
        ariaLabel={t('adminWriting.filterLabel')}
        idPrefix={TABS}
        value={filter}
        onChange={(id) => set({ filter: id === 'pending' ? null : id })}
        tabs={FILTERS.map((f) => ({ id: f, label: t(`adminWriting.filters.${f}`) }))}
      />
      <div role="tabpanel" id={panelId(TABS, filter)} aria-labelledby={tabId(TABS, filter)} className="stack">
        <ResultCount total={query.data?.meta.total} loading={query.isPending} />
        <DataTable
          caption={t(`adminWriting.filters.${filter}`)}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          loading={query.isPending}
          error={query.isError}
          onRetry={() => void query.refetch()}
          pagination={lastPage > 1 ? { page, pageCount: lastPage, onChange: setPage } : undefined}
          emptyState={<EmptyState art="exams" title={t('adminWriting.empty')} description={t('adminWriting.emptyHint')} />}
        />
      </div>
    </div>
  )
}
