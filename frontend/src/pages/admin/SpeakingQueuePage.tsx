import { Link } from 'react-router'
import { listSpeakingQueue, type AdminSpeakingQueueRow, type SpeakingQueueFilter } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { DataTable, type DataColumn } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Tabs, panelId, tabId } from '../../components/ui/Tabs'
import { useListParams } from '../../features/account/FilterBar'
import { AdminPageHeader, AdminSeo, ResultCount, formatDateTime, useAdminList } from '../../features/admin/ui'
import { bandText } from '../../features/dashboard/format'
import { formatClock } from '../../features/exam-player/logic/timer'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

const FILTERS: SpeakingQueueFilter[] = ['pending', 'failed', 'verified']
const TABS = 'adm-speaking'
const parseFilter = (v: string): SpeakingQueueFilter => FILTERS.find((f) => f === v) ?? 'pending'

/** Verified, upload failed or waiting: one badge per row, the text carries the state (not the colour alone). */
function RowStatus({ row, filter }: { row: AdminSpeakingQueueRow; filter: SpeakingQueueFilter }) {
  const { t } = useT()
  if (row.status === 'VERIFIED') return <Badge tone="success">{t('adminSpeaking.verified')}</Badge>
  if (filter === 'failed' || row.recording_status !== 'COMPLETE') return <Badge tone="error">{t('adminSpeaking.uploadFailed')}</Badge>
  return <Badge tone="neutral">{t('adminSpeaking.filters.pending')}</Badge>
}

/** ADMIN-only queue of Speaking submissions (pending, upload failed, verified). */
export default function AdminSpeakingQueuePage() {
  const { t } = useT()
  const { page, get, set, setPage } = useListParams()
  const filter = parseFilter(get('filter'))
  const query = useAdminList('speaking-queue', { filter, page }, listSpeakingQueue)
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1

  const columns: DataColumn<AdminSpeakingQueueRow>[] = [
    {
      key: 'student',
      header: t('adminSpeaking.cols.student'),
      priority: 1,
      isPrimary: true,
      render: (r) => <Link to={`/admin/speaking/${encodeURIComponent(r.id)}`}>{r.student.name}</Link>,
    },
    { key: 'exam', header: t('adminSpeaking.cols.exam'), priority: 2, render: (r) => r.exam_title },
    { key: 'part', header: t('adminSpeaking.cols.part'), priority: 2, render: (r) => t('exam.speaking.partN', { n: r.part }) },
    { key: 'duration', header: t('adminSpeaking.cols.duration'), priority: 3, render: (r) => (r.duration_ms === null ? '' : formatClock(Math.round(r.duration_ms / 1000))) },
    { key: 'status', header: t('adminSpeaking.cols.status'), priority: 1, render: (r) => <RowStatus row={r} filter={filter} /> },
    { key: 'band', header: t('adminSpeaking.cols.band'), priority: 2, render: (r) => (r.band === null ? '' : bandText(r.band)) },
    { key: 'submitted', header: t('adminSpeaking.cols.submitted'), priority: 3, render: (r) => formatDateTime(r.submitted_at ?? r.created_at) },
  ]

  return (
    <div className="stack">
      <AdminSeo title={t('adminSpeaking.title')} />
      <AdminPageHeader title={t('adminSpeaking.title')} description={t('adminSpeaking.description')} />
      <Tabs
        ariaLabel={t('adminSpeaking.filterLabel')}
        idPrefix={TABS}
        value={filter}
        onChange={(id) => set({ filter: id === 'pending' ? null : id })}
        tabs={FILTERS.map((f) => ({ id: f, label: t(`adminSpeaking.filters.${f}`) }))}
      />
      <div role="tabpanel" id={panelId(TABS, filter)} aria-labelledby={tabId(TABS, filter)} className="stack">
        <ResultCount total={query.data?.meta.total} loading={query.isPending} />
        <DataTable
          caption={t(`adminSpeaking.filters.${filter}`)}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          loading={query.isPending}
          error={query.isError}
          onRetry={() => void query.refetch()}
          pagination={lastPage > 1 ? { page, pageCount: lastPage, onChange: setPage } : undefined}
          emptyState={<EmptyState art="exams" title={t('adminSpeaking.empty')} description={t('adminSpeaking.emptyHint')} />}
        />
      </div>
    </div>
  )
}
