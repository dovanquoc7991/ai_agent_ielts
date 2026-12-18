import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ADMIN_LEVELS, deleteAdminVocabWord, getAdminVocabTopic, isApiError, type AdminLevelName, type AdminTopic, type AdminWord } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn, type RowAction } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { Skeleton } from '../../../components/ui/Skeleton'
import { TabPanel, Tabs } from '../../../components/ui/Tabs'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert } from '../ui'
import { AiWordsModal } from './AiWordsModal'
import { TopicJsonEditor } from './TopicJsonEditor'
import { WordModal } from './WordModal'
import '../../../pages/pages.css'
import './adminVocab.css'

/** The words of one IELTS topic: a tab per level to edit them one by one, and a tab to edit the whole topic as JSON. */
export default function AdminVocabTopicPage() {
  const { topicId = '' } = useParams()
  const { t, locale } = useT()
  const [params, setParams] = useSearchParams()
  const [aiOpen, setAiOpen] = useState(false)
  const query = useQuery({ queryKey: adminKeys.detail('vocab-topics', topicId), queryFn: ({ signal }) => getAdminVocabTopic(topicId, signal) })

  if (query.isPending) return <Skeleton variant="card" height={320} />
  if (query.isError) {
    const notFound = isApiError(query.error) && query.error.status === 404
    return (
      <ErrorState
        variant={notFound ? '404' : 'inline'}
        title={notFound ? t('admin.vocabulary.topic.notFound') : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={t('common.tryAgain')}
        actions={<Link to="/admin/vocabulary">{t('admin.vocabulary.topic.back')}</Link>}
      />
    )
  }

  const topic = query.data
  const name = locale === 'vi' ? topic.name_vi : topic.name
  const raw = params.get('tab')
  const tab = raw === 'json' ? 'json' : (ADMIN_LEVELS.find((l) => l.toLowerCase() === raw) ?? 'Basic')
  return (
    <div className="stack av-topic">
      <AdminSeo title={name} />
      <AdminPageHeader
        title={name}
        actions={
          <Button variant="secondary" leftIcon={<Sparkles size={16} aria-hidden="true" />} onClick={() => setAiOpen(true)}>
            {t('admin.vocabulary.aiWords.open')}
          </Button>
        }
        breadcrumb={[{ label: t('admin.vocabulary.title'), to: '/admin/vocabulary' }, { label: name }]}
      />
      <Tabs
        ariaLabel={t('admin.vocabulary.topic.tabs')}
        idPrefix="vocab-topic"
        value={tab}
        onChange={(id) => setParams({ tab: id.toLowerCase() }, { replace: true })}
        tabs={[
          ...topic.levels.map((l) => ({ id: l.name, label: `${t(`admin.vocabulary.level.${l.name}`)} (${l.words.length})` })),
          { id: 'json', label: t('admin.vocabulary.topic.json') },
        ]}
      />
      <TabPanel idPrefix="vocab-topic" id={tab}>
        {tab === 'json' ? <TopicJsonEditor key={topic.id} topic={topic} /> : <LevelWords key={tab} topic={topic} level={tab} />}
      </TabPanel>
      {aiOpen && <AiWordsModal topicId={topic.id} onClose={() => setAiOpen(false)} />}
    </div>
  )
}

function LevelWords({ topic, level }: { topic: AdminTopic; level: AdminLevelName }) {
  const { t } = useT()
  const [editing, setEditing] = useState<AdminWord | 'new' | null>(null)
  const [deleting, setDeleting] = useState<AdminWord | null>(null)
  const [error, setError] = useState<string | null>(null)
  const remove = useAdminMutation((w: AdminWord) => deleteAdminVocabWord(w.id), {
    success: t('admin.vocabulary.topic.deleted'),
    onSuccess: () => setDeleting(null),
    onError: () => {
      setDeleting(null)
      setError(t('admin.vocabulary.topic.deleteFailed'))
    },
  })
  const columns: DataColumn<AdminWord>[] = [
    { key: 'word', header: t('admin.vocabulary.topic.columns.word'), priority: 1, isPrimary: true },
    { key: 'part_of_speech', header: t('admin.vocabulary.topic.columns.pos'), priority: 2 },
    { key: 'vietnamese_meaning', header: t('admin.vocabulary.topic.columns.meaning'), priority: 1 },
    { key: 'examples', header: t('admin.vocabulary.topic.columns.examples'), priority: 3, align: 'end', render: (w) => w.examples.length },
  ]
  const actions = (w: AdminWord): RowAction[] => [
    { label: t('admin.vocabulary.topic.edit'), onSelect: () => setEditing(w) },
    {
      label: t('admin.vocabulary.topic.delete'),
      destructive: true,
      onSelect: () => {
        setError(null)
        setDeleting(w)
      },
    },
  ]
  const add = <Button onClick={() => setEditing('new')}>{t('admin.vocabulary.topic.add')}</Button>
  return (
    <div className="stack">
      <FormAlert message={error} />
      <div className="adm-actions">{add}</div>
      <DataTable
        caption={t('admin.vocabulary.topic.caption', { level: t(`admin.vocabulary.level.${level}`) })}
        columns={columns}
        rows={topic.levels.find((l) => l.name === level)?.words ?? []}
        rowKey={(w) => w.id}
        rowActions={actions}
        emptyState={<EmptyState art="words" title={t('admin.vocabulary.topic.empty.title')} description={t('admin.vocabulary.topic.empty.text')} action={add} />}
      />
      {editing && <WordModal topicId={topic.id} level={level} word={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        title={t('admin.vocabulary.topic.deleteTitle')}
        description={deleting ? t('admin.vocabulary.topic.deleteText', { word: deleting.word }) : undefined}
        confirmLabel={t('admin.vocabulary.topic.delete')}
        destructive
        loading={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  )
}
