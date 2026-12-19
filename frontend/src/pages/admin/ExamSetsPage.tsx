import { Link } from 'react-router'
import { listAdminExamSets, type AdminExamSet } from '../../api'
import { Button } from '../../components/ui/Button'
import { DataTable, type DataColumn } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { FilterBar, useListParams } from '../../features/account/FilterBar'
import { AdminPageHeader, AdminSeo, ResultCount, formatDateTime, useAdminList } from '../../features/admin/ui'
import { MODES, MODULES, SKILLS } from '../../features/exams/families'
import { MODE_KEY, MODULE_KEY, PUBLICATION_STATUS_KEY, SKILL_KEY, enumOptions } from '../../features/exams/labels'
import { PublicationBadge } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

export default function AdminExamSetsPage() {
  const { t } = useT()
  const { page, get, set, setPage } = useListParams()
  const params = {
    page,
    q: get('q') || undefined,
    status: get('status') || undefined,
    kind: get('kind') || undefined,
    skill: get('skill') || undefined,
    module: get('module') || undefined,
  }
  const query = useAdminList('exam-sets', params, listAdminExamSets)
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1
  const filtering = Object.values({ ...params, page: undefined }).some(Boolean)

  const columns: DataColumn<AdminExamSet>[] = [
    {
      key: 'title',
      header: t('bank.col.title'),
      priority: 1,
      isPrimary: true,
      render: (s) => (
        <>
          <Link to={`/admin/exam-sets/${s.id}`}>{s.title}</Link>
          <br />
          <span className="adm-note adm-code">{s.slug}</span>
        </>
      ),
    },
    { key: 'kind', header: t('exams.set.kind'), priority: 2, render: (s) => t(MODE_KEY[s.kind]) },
    { key: 'skill', header: t('bank.col.skill'), priority: 2, render: (s) => (s.skill ? t(SKILL_KEY[s.skill]) : t('exams.set.allSkills')) },
    { key: 'module', header: t('bank.col.module'), priority: 3, render: (s) => t(MODULE_KEY[s.module]) },
    { key: 'status', header: t('bank.col.status'), priority: 1, render: (s) => <PublicationBadge status={s.status} /> },
    {
      key: 'current',
      header: t('exams.set.currentVersion'),
      priority: 2,
      render: (s) => (s.current_version ? t('exams.versionN', { n: s.current_version.version }) : t('exams.set.noCurrent')),
    },
    { key: 'updated', header: t('bank.col.updated'), priority: 3, render: (s) => formatDateTime(s.updated_at) },
  ]

  return (
    <div className="stack">
      <AdminSeo title={t('exams.title')} />
      <AdminPageHeader
        title={t('exams.title')}
        description={t('exams.description')}
        actions={
          <>
            <Button variant="secondary" to="/admin/exam-sets/new-part">
              {t('examBuilder.entryPart')}
            </Button>
            <Button variant="secondary" to="/admin/exam-sets/new-full">
              {t('examBuilder.entryFull')}
            </Button>
            <Button variant="secondary" to="/admin/exam-import">
              {t('examImport.entry')}
            </Button>
            <Button to="/admin/exam-sets/new">{t('exams.create')}</Button>
          </>
        }
      />
      <FilterBar
        filters={[
          { key: 'status', label: t('bank.col.status'), options: enumOptions(['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const, PUBLICATION_STATUS_KEY, t) },
          { key: 'kind', label: t('exams.set.kind'), options: enumOptions(MODES, MODE_KEY, t) },
          { key: 'skill', label: t('bank.col.skill'), options: enumOptions(SKILLS, SKILL_KEY, t) },
          { key: 'module', label: t('bank.col.module'), options: enumOptions(MODULES, MODULE_KEY, t) },
        ]}
        searchKey="q"
        searchLabel={t('exams.search')}
        get={get}
        set={set}
      />
      <ResultCount total={query.data?.meta.total} loading={query.isPending} />
      <DataTable
        caption={t('exams.title')}
        columns={columns}
        rows={rows}
        rowKey={(s) => s.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={lastPage > 1 ? { page, pageCount: lastPage, onChange: setPage } : undefined}
        emptyState={
          <EmptyState
            art={filtering ? 'search' : 'exams'}
            title={filtering ? t('bank.list.noResults') : t('exams.empty')}
            description={filtering ? t('bank.list.noResultsHint') : t('exams.emptyHint')}
            action={!filtering ? <Button to="/admin/exam-sets/new">{t('exams.create')}</Button> : undefined}
          />
        }
      />
    </div>
  )
}
