import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  createAdminVocabTopic,
  deleteAdminVocabTopic,
  isApiError,
  listAdminVocabTopics,
  updateAdminVocabTopic,
  type AdminVocabTopic,
  type AdminVocabTopicBody,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn, type RowAction } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ConfirmDialog, Modal } from '../../../components/ui/Modal'
import { TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert } from '../ui'
import { VocabAdminNav } from './VocabAdminShared'
import '../../../pages/pages.css'

const SLUG = /^[a-z0-9-]{1,60}$/

function TopicModal({ topic, onClose }: { topic: AdminVocabTopic | null; onClose: () => void }) {
  const { t } = useT()
  const [v, setV] = useState({ slug: topic?.slug ?? '', name_en: topic?.name_en ?? '', name_vi: topic?.name_vi ?? '', position: String(topic?.position ?? 0) })
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const save = useAdminMutation(
    (body: AdminVocabTopicBody) => (topic ? updateAdminVocabTopic(topic.id, body) : createAdminVocabTopic(body)),
    {
      success: topic ? t('admin.vocabulary.topics.updated') : t('admin.vocabulary.topics.created'),
      onSuccess: onClose,
      onError: (error) => {
        const f = fieldErrors(error)
        setServer(f)
        setFailed(Object.keys(f).length === 0)
      },
    },
  )
  const local: Record<string, string> = {}
  if (submitted) {
    if (!SLUG.test(v.slug)) local.slug = t('admin.vocabulary.topics.errors.slug')
    if (!v.name_en.trim()) local.name_en = t('admin.vocabulary.topics.errors.nameEn')
    if (!v.name_vi.trim()) local.name_vi = t('admin.vocabulary.topics.errors.nameVi')
    if (!/^\d{1,5}$/.test(v.position.trim())) local.position = t('admin.vocabulary.topics.errors.position')
  }
  const err = (k: string) => local[k] || server[k] || undefined
  const set = (k: keyof typeof v, value: string) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: value }))
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    if (!SLUG.test(v.slug) || !v.name_en.trim() || !v.name_vi.trim() || !/^\d{1,5}$/.test(v.position.trim())) return
    save.mutate({ slug: v.slug, name_en: v.name_en.trim(), name_vi: v.name_vi.trim(), position: Number(v.position) })
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={t(topic ? 'admin.vocabulary.topics.editTitle' : 'admin.vocabulary.topics.newTitle')}
      size="sm"
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-topic-form" loading={save.isPending} disabled={save.throttle.locked}>
            {t('admin.vocabulary.topics.save')}
          </Button>
        </>
      }
    >
      <form id="vocab-topic-form" className="vocab-form" onSubmit={submit} noValidate>
        {failed && <Alert tone="error">{t('admin.vocabulary.topics.failed')}</Alert>}
        <TextField label={t('admin.vocabulary.topics.slug')} required maxLength={60} hint={t('admin.vocabulary.topics.slugHint')} value={v.slug} error={err('slug')} onChange={(e) => set('slug', e.target.value)} />
        <TextField label={t('admin.vocabulary.topics.nameEn')} required maxLength={80} value={v.name_en} error={err('name_en')} onChange={(e) => set('name_en', e.target.value)} />
        <TextField label={t('admin.vocabulary.topics.nameVi')} required maxLength={80} value={v.name_vi} error={err('name_vi')} onChange={(e) => set('name_vi', e.target.value)} />
        <TextField label={t('admin.vocabulary.topics.position')} required inputMode="numeric" value={v.position} error={err('position')} onChange={(e) => set('position', e.target.value)} />
      </form>
    </Modal>
  )
}

export default function AdminTopicsPage() {
  const { t } = useT()
  const query = useQuery({ queryKey: adminKeys.list('vocab-topics', {}), queryFn: ({ signal }) => listAdminVocabTopics(signal) })
  const [editing, setEditing] = useState<AdminVocabTopic | 'new' | null>(null)
  const [deleting, setDeleting] = useState<AdminVocabTopic | null>(null)
  const [error, setError] = useState<string | null>(null)
  const remove = useAdminMutation((tp: AdminVocabTopic) => deleteAdminVocabTopic(tp.id), {
    success: t('admin.vocabulary.topics.deleted'),
    onSuccess: () => setDeleting(null),
    onError: (e) => {
      setDeleting(null)
      setError(isApiError(e) && e.reason === 'topic_in_use' ? t('admin.vocabulary.topics.inUse') : t('admin.vocabulary.topics.deleteFailed'))
    },
  })
  const columns: DataColumn<AdminVocabTopic>[] = [
    { key: 'name_en', header: t('admin.vocabulary.topics.nameEn'), priority: 1, isPrimary: true },
    { key: 'name_vi', header: t('admin.vocabulary.topics.nameVi'), priority: 1 },
    { key: 'slug', header: t('admin.vocabulary.topics.slug'), priority: 2, render: (x) => <code className="adm-code">{x.slug}</code> },
    { key: 'position', header: t('admin.vocabulary.topics.position'), priority: 3, align: 'end' },
    { key: 'words_count', header: t('admin.vocabulary.topics.wordsCount'), priority: 2, align: 'end' },
  ]
  const actions = (tp: AdminVocabTopic): RowAction[] => [
    { label: t('admin.vocabulary.topics.edit'), onSelect: () => setEditing(tp) },
    { label: t('admin.vocabulary.topics.delete'), destructive: true, onSelect: () => { setError(null); setDeleting(tp) } },
  ]
  return (
    <div className="stack">
      <AdminSeo title={t('admin.vocabulary.topics.title')} />
      <AdminPageHeader title={t('admin.vocabulary.topics.title')} actions={<Button onClick={() => setEditing('new')}>{t('admin.vocabulary.topics.new')}</Button>} />
      <VocabAdminNav />
      <FormAlert message={error} />
      <DataTable
        caption={t('admin.vocabulary.topics.title')}
        columns={columns}
        rows={query.data ?? []}
        rowKey={(x) => x.id}
        rowActions={actions}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        emptyState={<EmptyState art="topics" title={t('admin.vocabulary.topics.empty.title')} description={t('admin.vocabulary.topics.empty.text')} action={<Button onClick={() => setEditing('new')}>{t('admin.vocabulary.topics.new')}</Button>} />}
      />
      {editing && <TopicModal key={editing === 'new' ? 'new' : editing.id} topic={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        title={t('admin.vocabulary.topics.deleteTitle')}
        description={deleting ? t('admin.vocabulary.topics.deleteText', { name: deleting.name_en }) : undefined}
        confirmLabel={t('admin.vocabulary.topics.delete')}
        destructive
        loading={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  )
}
