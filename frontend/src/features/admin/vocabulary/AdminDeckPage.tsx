import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import {
  addAdminDeckWord,
  deleteAdminVocabDeck,
  getAdminVocabDeck,
  isApiError,
  listAdminVocabWords,
  removeAdminDeckWord,
  setAdminVocabDeckStatus,
  updateAdminVocabDeck,
  type AdminDeck,
  type CefrLevel,
  type DeckStatus,
} from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { SearchField } from '../../../components/ui/fields'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { adminKeys } from '../keys'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert } from '../ui'
import { DeckCoverField } from '../../vocabulary/DeckCoverField'
import { coverBody, NO_COVER_CHANGE, type CoverChoice } from '../../vocabulary/deckCoverLogic'
import { DeckFields } from './AdminDecksPage'
import { VocabAdminNav, VocabStatusBadge } from './VocabAdminShared'
import '../../../pages/pages.css'

const DECK_ACTIONS: Record<DeckStatus, { to: DeckStatus; labelKey: MessageKey; primary?: boolean }[]> = {
  DRAFT: [
    { to: 'PUBLISHED', labelKey: 'admin.vocabulary.status.actions.publish', primary: true },
    { to: 'ARCHIVED', labelKey: 'admin.vocabulary.status.actions.archive' },
  ],
  PUBLISHED: [
    { to: 'ARCHIVED', labelKey: 'admin.vocabulary.status.actions.archive' },
    { to: 'DRAFT', labelKey: 'admin.vocabulary.status.actions.toDraft' },
  ],
  ARCHIVED: [
    { to: 'DRAFT', labelKey: 'admin.vocabulary.status.actions.toDraft' },
    { to: 'PUBLISHED', labelKey: 'admin.vocabulary.status.actions.publish' },
  ],
}

function DeckWords({ deck }: { deck: AdminDeck }) {
  const { t } = useT()
  const [q, setQ] = useState('')
  const [error, setError] = useState<string | null>(null)
  const found = useQuery({
    queryKey: adminKeys.list('vocab-words', { q, per_page: 10, picker: true }),
    queryFn: ({ signal }) => listAdminVocabWords({ q: q.trim(), per_page: 10 }, signal),
    enabled: q.trim() !== '',
  })
  const inDeck = new Set((deck.words ?? []).map((w) => w.word_id))
  const add = useAdminMutation((wordId: string) => addAdminDeckWord(deck.id, wordId), {
    success: t('admin.vocabulary.decks.wordAdded'),
    onError: () => setError(t('admin.vocabulary.decks.wordFailed')),
  })
  const remove = useAdminMutation((wordId: string) => removeAdminDeckWord(deck.id, wordId), {
    success: t('admin.vocabulary.decks.wordRemoved'),
    onError: () => setError(t('admin.vocabulary.decks.wordFailed')),
  })
  const candidates = (found.data?.data ?? []).filter((w) => !inDeck.has(w.id))
  return (
    <section className="stack" aria-labelledby="vocab-deck-words-h">
      <h2 id="vocab-deck-words-h">{t('admin.vocabulary.decks.words')}</h2>
      <FormAlert message={error} />
      {(deck.words ?? []).length === 0 ? (
        <p className="adm-note">{t('admin.vocabulary.decks.noWords')}</p>
      ) : (
        <ol className="adm-rows" aria-label={t('admin.vocabulary.decks.words')}>
          {(deck.words ?? []).map((w) => (
            <li key={w.word_id} className="adm-row">
              <span className="adm-row__main">
                <Link to={`/admin/vocabulary/words/${w.word_id}`}>{w.headword}</Link> <span className="adm-note">{w.pos}</span> <VocabStatusBadge status={w.status} />
              </span>
              <Button variant="ghost" size="sm" onClick={() => { setError(null); remove.mutate(w.word_id) }} loading={remove.isPending && remove.variables === w.word_id}>
                {t('admin.vocabulary.decks.removeWord')}
                {' '}<span className="visually-hidden">{w.headword}</span>
              </Button>
            </li>
          ))}
        </ol>
      )}
      <Card padding="lg">
        <div className="stack">
          <SearchField label={t('admin.vocabulary.decks.addSearch')} hint={t('admin.vocabulary.decks.addHint')} autoComplete="off" onDebouncedChange={setQ} />
          {q.trim() && !found.isPending && candidates.length === 0 && <p className="adm-note">{t('admin.vocabulary.decks.addNone')}</p>}
          {candidates.length > 0 && (
            <ul className="adm-rows" aria-label={t('admin.vocabulary.decks.addResults')}>
              {candidates.map((w) => (
                <li key={w.id} className="adm-row">
                  <span className="adm-row__main">
                    {w.headword} <span className="adm-note">{w.pos}</span> <VocabStatusBadge status={w.status} />
                  </span>
                  <Button size="sm" onClick={() => { setError(null); add.mutate(w.id) }} loading={add.isPending && add.variables === w.id}>
                    {t('admin.vocabulary.decks.addWord')}
                    {' '}<span className="visually-hidden">{w.headword}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </section>
  )
}

function DeckEditor({ deck }: { deck: AdminDeck }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [v, setV] = useState<{ title: string; description: string; topic: string; level: CefrLevel | '' }>({
    title: deck.title,
    description: deck.description ?? '',
    topic: deck.topic ?? '',
    level: deck.level ?? '',
  })
  const [cover, setCover] = useState<CoverChoice>(NO_COVER_CHANGE)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const save = useAdminMutation((body: Parameters<typeof updateAdminVocabDeck>[1]) => updateAdminVocabDeck(deck.id, body), {
    success: t('admin.vocabulary.decks.saved'),
    onError: (error) => {
      const f = fieldErrors(error)
      setServer(f)
      if (Object.keys(f).length === 0) setFormError(t('admin.vocabulary.decks.failed'))
    },
  })
  const status = useAdminMutation((to: DeckStatus) => setAdminVocabDeckStatus(deck.id, to), {
    success: (_, to) => t('admin.vocabulary.status.changed', { status: t(`admin.vocabulary.status.${to}` as const) }),
    onError: () => setFormError(t('admin.vocabulary.status.failed')),
  })
  const remove = useAdminMutation(() => deleteAdminVocabDeck(deck.id), {
    success: t('admin.vocabulary.decks.deleted'),
    onSuccess: () => navigate('/admin/vocabulary/decks', { replace: true }),
    onError: () => {
      setDeleting(false)
      setFormError(t('admin.vocabulary.decks.failed'))
    },
  })
  const titleError = submitted && !v.title.trim() ? t('admin.vocabulary.decks.errors.title') : server.title
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    if (!v.title.trim()) return
    save.mutate({ title: v.title.trim(), description: v.description.trim() || null, topic: v.topic || null, level: v.level || null, ...coverBody(cover) })
  }
  return (
    <div className="stack">
      <VocabAdminNav />
      <AdminSeo title={deck.title} />
      <AdminPageHeader
        title={deck.title}
        breadcrumb={[{ label: t('admin.vocabulary.decks.title'), to: '/admin/vocabulary/decks' }, { label: deck.title }]}
        actions={
          <Button variant="danger" onClick={() => setDeleting(true)}>
            {t('admin.vocabulary.decks.delete')}
          </Button>
        }
      />
      <FormAlert message={formError} />
      <Card padding="lg">
        <div className="adm-actions">
          <span>{t('admin.vocabulary.status.label')}</span>
          <VocabStatusBadge status={deck.status} />
          {DECK_ACTIONS[deck.status].map((a) => (
            <Button key={a.to} variant={a.primary ? 'primary' : 'secondary'} loading={status.isPending && status.variables === a.to} onClick={() => { setFormError(null); status.mutate(a.to) }}>
              {t(a.labelKey)}
            </Button>
          ))}
        </div>
      </Card>
      <form onSubmit={submit} noValidate>
        <Card padding="lg">
          <fieldset className="adm-fieldset">
            <legend>{t('admin.vocabulary.decks.details')}</legend>
            <DeckFields v={v} onChange={(p) => { setServer({}); setV((cur) => ({ ...cur, ...p })) }} errors={{ ...server, title: titleError }} />
            <DeckCoverField current={deck.cover_url} value={cover} onChange={setCover} serverError={server.cover} />
            <div>
              <Button type="submit" loading={save.isPending} disabled={save.throttle.locked}>
                {t('admin.vocabulary.decks.save')}
              </Button>
            </div>
          </fieldset>
        </Card>
      </form>
      <DeckWords deck={deck} />
      <ConfirmDialog
        open={deleting}
        title={t('admin.vocabulary.decks.deleteTitle')}
        description={t('admin.vocabulary.decks.deleteText', { title: deck.title })}
        confirmLabel={t('admin.vocabulary.decks.delete')}
        destructive
        loading={remove.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={() => remove.mutate()}
      />
    </div>
  )
}

export default function AdminDeckPage() {
  const { id = '' } = useParams()
  const { t } = useT()
  const query = useQuery({ queryKey: adminKeys.detail('vocab-decks', id), queryFn: ({ signal }) => getAdminVocabDeck(id, signal) })
  if (query.isPending) return <Skeleton variant="card" height={240} />
  if (query.isError) {
    const notFound = isApiError(query.error) && query.error.status === 404
    return (
      <ErrorState
        variant={notFound ? '404' : 'inline'}
        title={notFound ? t('admin.vocabulary.decks.notFound') : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={t('common.tryAgain')}
        actions={<Link to="/admin/vocabulary/decks">{t('admin.vocabulary.decks.back')}</Link>}
      />
    )
  }
  return <DeckEditor key={`${query.data.id}-${query.data.status}-${query.data.title}-${query.data.cover_url}`} deck={query.data} />
}
