import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ADMIN_LEVELS, listAdminVocabTopics, type AdminTopicSummary } from '../../../api'
import { DataTable, type DataColumn } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { AdminPageHeader, AdminSeo } from '../ui'
import '../../../pages/pages.css'

/** The IELTS topics. They are fixed by the system, so there is nothing to add or delete here, only their words. */
export default function AdminVocabTopicsPage() {
  const { t } = useT()
  const query = useQuery({ queryKey: adminKeys.list('vocab-topics', {}), queryFn: ({ signal }) => listAdminVocabTopics(signal) })
  const columns: DataColumn<AdminTopicSummary>[] = [
    { key: 'name', header: t('admin.vocabulary.topics.topic'), priority: 1, isPrimary: true, render: (x) => <Link to={`/admin/vocabulary/topics/${x.id}`}>{x.name}</Link> },
    { key: 'name_vi', header: t('admin.vocabulary.topics.nameVi'), priority: 2 },
    ...ADMIN_LEVELS.map((level): DataColumn<AdminTopicSummary> => ({
      key: level,
      header: t(`admin.vocabulary.level.${level}`),
      priority: 3,
      align: 'end',
      render: (x) => x.levels.find((l) => l.name === level)?.words_count ?? 0,
    })),
    { key: 'words_count', header: t('admin.vocabulary.topics.total'), priority: 1, align: 'end' },
  ]
  return (
    <div className="stack">
      <AdminSeo title={t('admin.vocabulary.title')} />
      <AdminPageHeader title={t('admin.vocabulary.title')} description={t('admin.vocabulary.description')} />
      <DataTable
        caption={t('admin.vocabulary.topics.caption')}
        columns={columns}
        rows={query.data ?? []}
        rowKey={(x) => x.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        emptyState={<EmptyState art="topics" title={t('admin.vocabulary.topics.empty.title')} description={t('admin.vocabulary.topics.empty.text')} />}
      />
    </div>
  )
}
