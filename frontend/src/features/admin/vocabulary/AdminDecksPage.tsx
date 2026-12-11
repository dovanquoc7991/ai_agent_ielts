import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { CEFR_LEVELS, createAdminVocabDeck, DECK_STATUSES, listAdminVocabDecks, listAdminVocabTopics, type AdminDeck, type CefrLevel } from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Modal } from '../../../components/ui/Modal'
import { Select, TextField, Textarea } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { DeckCoverField } from '../../vocabulary/DeckCoverField'
import { coverBody, NO_COVER_CHANGE, type CoverChoice } from '../../vocabulary/deckCoverLogic'
import { FilterBar, hasActiveFilters, useListParams } from '../../account/FilterBar'
import { adminKeys } from '../keys'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, ResultCount, useAdminList } from '../ui'
import { VocabAdminNav, VocabStatusBadge } from './VocabAdminShared'
import '../../../pages/pages.css'

/** Title, description, topic and level fields shared by the create dialog and the deck page. */
export function DeckFields({
  v,
  onChange,
  errors,
}: {
  v: { title: string; description: string; topic: string; level: CefrLevel | '' }
  onChange: (patch: Partial<{ title: string; description: string; topic: string; level: CefrLevel | '' }>) => void
  errors: Record<string, string | undefined>
}) {
  const { t } = useT()
  const topics = useQuery({ queryKey: adminKeys.list('vocab-topics', {}), queryFn: ({ signal }) => listAdminVocabTopics(signal) })
  const none = t('admin.vocabulary.editor.none')
  return (
    <>
      <TextField label={t('admin.vocabulary.decks.fields.title')} required maxLength={120} value={v.title} error={errors.title} onChange={(e) => onChange({ title: e.target.value })} />
      <Textarea label={t('admin.vocabulary.decks.fields.description')} rows={3} maxLength={500} value={v.description} error={errors.description} onChange={(e) => onChange({ description: e.target.value })} />
      <div className="adm-grid2">
        <Select label={t('admin.vocabulary.decks.fields.topic')} value={v.topic} placeholder={none} error={errors.topic} options={[{ value: '', label: none }, ...(topics.data ?? []).map((x) => ({ value: x.slug, label: x.name_en }))]} onChange={(e) => onChange({ topic: e.target.value })} />
        <Select label={t('admin.vocabulary.decks.fields.level')} value={v.level} placeholder={none} error={errors.level} options={[{ value: '', label: none }, ...CEFR_LEVELS.map((l) => ({ value: l, label: l }))]} onChange={(e) => onChange({ level: e.target.value as CefrLevel | '' })} />
      </div>
    </>
  )
}

function CreateDeckModal({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [v, setV] = useState<{ title: string; description: string; topic: string; level: CefrLevel | '' }>({ title: '', description: '', topic: '', level: '' })
  const [cover, setCover] = useState<CoverChoice>(NO_COVER_CHANGE)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const create = useAdminMutation(createAdminVocabDeck, {
    success: t('admin.vocabulary.decks.created'),
    onSuccess: (deck) => navigate(`/admin/vocabulary/decks/${deck.id}`),
    onError: (error) => {
      const f = fieldErrors(error)
      setServer(f)
      setFailed(Object.keys(f).length === 0)
    },
  })
  const titleError = submitted && !v.title.trim() ? t('admin.vocabulary.decks.errors.title') : server.title
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    if (!v.title.trim()) return
    create.mutate({ title: v.title.trim(), description: v.description.trim() || null, topic: v.topic || null, level: v.level || null, ...coverBody(cover) })
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={t('admin.vocabulary.decks.newTitle')}
      size="md"
      dismissible={!create.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-admin-deck-form" loading={create.isPending} disabled={create.throttle.locked}>
            {t('admin.vocabulary.decks.create')}
          </Button>
        </>
      }
    >
      <form id="vocab-admin-deck-form" className="vocab-form" onSubmit={submit} noValidate>
        {failed && <Alert tone="error">{t('admin.vocabulary.decks.failed')}</Alert>}
        <DeckFields v={v} onChange={(p) => { setServer({}); setV((cur) => ({ ...cur, ...p })) }} errors={{ ...server, title: titleError }} />
        <DeckCoverField value={cover} onChange={setCover} serverError={server.cover} />
      </form>
    </Modal>
  )
}

export default function AdminDecksPage() {
  const { t } = useT()
  const { page, get, set, setPage } = useListParams()
  const [creating, setCreating] = useState(false)
  const params = { page, per_page: 20, status: get('status') || undefined, q: get('q').trim() || undefined }
  const query = useAdminList('vocab-decks', params, listAdminVocabDecks)
  const rows = query.data?.data ?? []
  const meta = query.data?.meta
  const filtering = hasActiveFilters(get, ['status', 'q'])
  const columns: DataColumn<AdminDeck>[] = [
    { key: 'title', header: t('admin.vocabulary.decks.fields.title'), priority: 1, isPrimary: true, render: (d) => <Link to={`/admin/vocabulary/decks/${d.id}`}>{d.title}</Link> },
    { key: 'level', header: t('admin.vocabulary.decks.fields.level'), priority: 2, render: (d) => d.level ?? '' },
    { key: 'topic', header: t('admin.vocabulary.decks.fields.topic'), priority: 3, render: (d) => d.topic ?? '' },
    { key: 'words_count', header: t('admin.vocabulary.decks.wordsCount'), priority: 2, align: 'end' },
    { key: 'status', header: t('admin.vocabulary.words.columns.status'), priority: 1, render: (d) => <VocabStatusBadge status={d.status} /> },
  ]
  return (
    <div className="stack">
      <AdminSeo title={t('admin.vocabulary.decks.title')} />
      <AdminPageHeader title={t('admin.vocabulary.decks.title')} description={t('admin.vocabulary.decks.description')} actions={<Button onClick={() => setCreating(true)}>{t('admin.vocabulary.decks.new')}</Button>} />
      <VocabAdminNav />
      <FilterBar
        filters={[{ key: 'status', label: t('admin.vocabulary.words.filters.status'), options: DECK_STATUSES.map((s) => ({ value: s, label: t(`admin.vocabulary.status.${s}` as const) })) }]}
        searchKey="q"
        searchLabel={t('admin.vocabulary.decks.search')}
        get={get}
        set={set}
      />
      <ResultCount total={meta?.total} loading={query.isPending} />
      <DataTable
        caption={t('admin.vocabulary.decks.title')}
        columns={columns}
        rows={rows}
        rowKey={(d) => d.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
        emptyState={
          filtering ? (
            <EmptyState art="search" title={t('admin.vocabulary.words.emptyFiltered.title')} description={t('admin.vocabulary.words.emptyFiltered.text')} action={<Button onClick={() => set({ q: null, status: null })}>{t('common.clearFilters')}</Button>} />
          ) : (
            <EmptyState art="decks" title={t('admin.vocabulary.decks.empty.title')} description={t('admin.vocabulary.decks.empty.text')} action={<Button onClick={() => setCreating(true)}>{t('admin.vocabulary.decks.new')}</Button>} />
          )
        }
      />
      {creating && <CreateDeckModal onClose={() => setCreating(false)} />}
    </div>
  )
}
