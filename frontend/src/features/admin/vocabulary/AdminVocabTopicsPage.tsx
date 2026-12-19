import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ADMIN_LEVELS, listAdminVocabTopics, type AdminTopicSummary } from '../../../api'
import { Plus, Sparkles } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { AdminPageHeader, AdminSeo } from '../ui'
import { AiTopicsModal } from './AiTopicsModal'
import { TopicFormModal } from './TopicFormModal'
import { VocabAdminNav } from './packShared'
import '../../../pages/pages.css'

/** The IELTS topics: add one by hand or let AI suggest some, then open one to edit its words. */
export default function AdminVocabTopicsPage() {
  const { t } = useT()
  const [dialog, setDialog] = useState<'add' | 'ai' | null>(null)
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
      <AdminPageHeader title={t('admin.vocabulary.title')} description={t('admin.vocabulary.description')}
        actions={
          <>
            <Button variant="secondary" leftIcon={<Sparkles size={16} aria-hidden="true" />} onClick={() => setDialog('ai')}>
              {t('admin.vocabulary.topics.suggestAi')}
            </Button>
            <Button leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => setDialog('add')}>
              {t('admin.vocabulary.topics.add')}
            </Button>
          </>
        }
      />
      <VocabAdminNav />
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
      {dialog === 'add' && <TopicFormModal onClose={() => setDialog(null)} />}
      {dialog === 'ai' && <AiTopicsModal onClose={() => setDialog(null)} />}
    </div>
  )
}
