import type { AttemptStatus, AttemptSummary, StudentExamKind } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable, type DataColumn } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Select } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import { useListParams } from '../account/FilterBar'
import { MODE_KEY } from '../exams/labels'
import { useAttemptHistory } from './hooks'
import { ATTEMPT_STATUS_KEY } from './labels'
import './exam-student.css'
import '../../pages/pages.css'
import '../account/account.css'

const STATUS_FILTERS: AttemptStatus[] = ['IN_PROGRESS', 'SUBMITTED', 'EXPIRED', 'ABANDONED']
const KIND_FILTERS: StudentExamKind[] = ['PRACTICE', 'PART_TEST']
const TONE = { IN_PROGRESS: 'warning', SUBMITTED: 'success', EXPIRED: 'neutral', ABANDONED: 'neutral', VOIDED: 'neutral' } as const

const pick = <T extends string>(v: string, allowed: readonly T[]): T | '' => ((allowed as readonly string[]).includes(v) ? (v as T) : '')

/** The learner's own attempts, newest first, with a way back into a running one or to a finished result. */
export default function AttemptHistoryPage() {
  const { t, formatDate, formatNumber } = useT()
  const { page, get, set, setPage } = useListParams()
  const status = pick(get('status'), STATUS_FILTERS)
  const mode = pick(get('mode'), KIND_FILTERS)
  const query = useAttemptHistory({ status, mode, page, per_page: 15 })
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1
  const filtering = status !== '' || mode !== ''

  const columns: DataColumn<AttemptSummary>[] = [
    { key: 'exam', header: t('exam.history.exam'), priority: 1, isPrimary: true, render: (a) => a.exam.title },
    { key: 'mode', header: t('exam.history.mode'), priority: 2, render: (a) => t(MODE_KEY[a.mode]) },
    {
      key: 'status',
      header: t('exam.history.status'),
      priority: 1,
      render: (a) => <Badge tone={TONE[a.status]}>{t(ATTEMPT_STATUS_KEY[a.status])}</Badge>,
    },
    {
      key: 'started',
      header: t('exam.history.started'),
      priority: 2,
      nowrap: true,
      render: (a) => formatDate(a.started_at, { dateStyle: 'medium', timeStyle: 'short' }),
    },
    {
      key: 'score',
      header: t('exam.history.score'),
      priority: 1,
      nowrap: true,
      render: (a) => (a.score ? t('exam.history.scoreValue', { score: formatNumber(a.score.raw_score), max: a.score.raw_max }) : '-'),
    },
    {
      key: 'action',
      header: t('common.actions'),
      priority: 1,
      align: 'end',
      render: (a) =>
        a.status === 'IN_PROGRESS' ? (
          <Button size="sm" to={`/exam/attempts/${a.id}`}>
            {t('exam.catalog.continue')}
          </Button>
        ) : a.status !== 'ABANDONED' && a.result_status === 'COMPLETE' ? (
          <Button size="sm" variant="secondary" to={`/dashboard/attempts/${a.id}/result`}>
            {t('exam.result.view')}
          </Button>
        ) : null,
    },
  ]

  return (
    <div className="stack">
      <Seo title={t('exam.history.seoTitle')} noindex canonicalPath={false} />
      <div className="acct-head xs-head">
        <div>
          <h1>{t('exam.history.title')}</h1>
        </div>
        <Button to="/dashboard/exams" variant="secondary">
          {t('exam.history.browse')}
        </Button>
      </div>
      <div className="filters">
        <Select
          label={t('exam.history.status')}
          fieldClassName="filters__field"
          options={[{ value: 'all', label: t('common.all') }, ...STATUS_FILTERS.map((s) => ({ value: s, label: t(ATTEMPT_STATUS_KEY[s]) }))]}
          value={status || 'all'}
          onChange={(e) => set({ status: e.target.value })}
        />
        <Select
          label={t('exam.history.mode')}
          fieldClassName="filters__field"
          options={[{ value: 'all', label: t('common.all') }, ...KIND_FILTERS.map((k) => ({ value: k, label: t(MODE_KEY[k]) }))]}
          value={mode || 'all'}
          onChange={(e) => set({ mode: e.target.value })}
        />
        {filtering && (
          <Button variant="ghost" onClick={() => set({ status: null, mode: null })}>
            {t('common.clearFilters')}
          </Button>
        )}
      </div>
      <DataTable
        caption={t('exam.history.caption')}
        columns={columns}
        rows={rows}
        rowKey={(a) => a.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={lastPage > 1 ? { page, pageCount: lastPage, onChange: setPage } : undefined}
        emptyState={
          <EmptyState
            title={filtering ? t('exam.history.noMatchTitle') : t('exam.history.emptyTitle')}
            description={filtering ? t('exam.history.noMatchText') : t('exam.history.emptyText')}
            action={
              filtering ? (
                <Button onClick={() => set({ status: null, mode: null })}>{t('common.clearFilters')}</Button>
              ) : (
                <Button to="/dashboard/exams">{t('exam.history.browse')}</Button>
              )
            }
          />
        }
      />
    </div>
  )
}
