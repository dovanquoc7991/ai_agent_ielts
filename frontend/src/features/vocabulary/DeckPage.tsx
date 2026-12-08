import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import { addDeckWord, deleteVocabDeck, isApiError, removeDeckWord, type DeckEntry } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Breadcrumb } from '../../components/ui/Breadcrumb'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { ConfirmDialog } from '../../components/ui/Modal'
import { SearchField } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { DeckFormModal } from './DeckFormModal'
import { useMyWords, useSaveToggle, useVocabDeck, useVocabMutation } from './hooks'
import { WordCard } from './VocabularyShared'
import './vocabulary.css'

const refOf = (e: DeckEntry) => e.word?.id ?? e.user_word?.id ?? ''

function AddWords({ deckId, inDeck }: { deckId: string; inDeck: Set<string> }) {
  const { t } = useT()
  const toast = useToast()
  const [q, setQ] = useState('')
  const found = useMyWords({ q: q.trim() || undefined, per_page: 10 })
  const add = useVocabMutation((ref: string) => addDeckWord(deckId, ref))
  const rows = q.trim() ? (found.data?.data ?? []).filter((w) => !inDeck.has(w.id)) : []
  return (
    <section className="vocab-section" aria-labelledby="vocab-add-words">
      <h2 id="vocab-add-words">{t('vocabulary.deck.addTitle')}</h2>
      <SearchField label={t('vocabulary.deck.addSearch')} hint={t('vocabulary.deck.addHint')} autoComplete="off" onDebouncedChange={setQ} />
      {q.trim() && !found.isPending && rows.length === 0 && <p className="vocab-lead">{t('vocabulary.deck.addNone')}</p>}
      {rows.length > 0 && (
        <ul className="vocab-list vocab-list--rows" aria-label={t('vocabulary.deck.addResults')}>
          {rows.map((w) => (
            <Card as="li" key={w.id} className="vocab-card">
              <div className="vocab-card__head">
                <strong>{w.term}</strong>
                {w.pos && <Badge tone="accent">{w.pos}</Badge>}
                <span className="vocab-card__meaning--second">{w.meaning}</span>
              </div>
              <div className="vocab-card__actions">
                <Button
                  size="sm"
                  loading={add.isPending && add.variables === w.id}
                  onClick={() =>
                    add.mutate(w.id, {
                      onSuccess: () => toast.success(t('vocabulary.deck.added', { word: w.term })),
                      onError: () => toast.error(t('vocabulary.deck.failed')),
                    })
                  }
                >
                  {t('vocabulary.deck.add')}
                  {' '}<span className="visually-hidden">{w.term}</span>
                </Button>
              </div>
            </Card>
          ))}
        </ul>
      )}
    </section>
  )
}

export default function DeckPage() {
  const { id = '' } = useParams()
  const { t } = useT()
  const toast = useToast()
  const navigate = useNavigate()
  const query = useVocabDeck(id)
  const { toggle, pendingId } = useSaveToggle()
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const remove = useVocabMutation((ref: string) => removeDeckWord(id, ref))
  const removeDeck = useVocabMutation(() => deleteVocabDeck(id))

  if (query.isPending) {
    return (
      <div className="vocab-page" aria-busy="true">
        <Skeleton variant="title" />
        <Skeleton variant="card" height={160} />
      </div>
    )
  }
  if (query.isError) {
    const notFound = isApiError(query.error) && query.error.status === 404
    return (
      <div className="vocab-page">
        {notFound ? (
          <EmptyState
            title={t('vocabulary.deck.notFound.title')}
            description={t('vocabulary.deck.notFound.text')}
            action={<Button to="/dashboard/vocabulary?view=decks">{t('vocabulary.deck.back')}</Button>}
          />
        ) : (
          <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        )}
      </div>
    )
  }

  const deck = query.data
  const mine = deck.kind === 'PERSONAL'
  const backTo = mine ? '/dashboard/vocabulary/my-words?view=decks' : '/dashboard/vocabulary?view=decks'
  const removeEntry = (e: DeckEntry, name: string) =>
    remove.mutate(refOf(e), {
      onSuccess: () => toast.success(t('vocabulary.deck.removed', { word: name })),
      onError: () => toast.error(t('vocabulary.deck.failed')),
    })
  const inDeck = new Set(deck.words.map(refOf))

  return (
    <div className="vocab-page">
      <Seo title={deck.title} noindex canonicalPath={false} />
      <Breadcrumb
        items={[
          { label: t(mine ? 'vocabulary.myWords.title' : 'vocabulary.bank.title'), to: backTo },
          { label: deck.title },
        ]}
      />
      <header className="vocab-head">
        <div className="vocab-head__row">
          <h1 tabIndex={-1}>{deck.title}</h1>
          {mine && (
            <div className="vocab-card__actions">
              <Button variant="secondary" size="sm" onClick={() => setRenaming(true)}>
                {t('vocabulary.deck.rename')}
              </Button>
              <Button variant="danger" size="sm" leftIcon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setDeleting(true)}>
                {t('vocabulary.deck.delete')}
              </Button>
            </div>
          )}
        </div>
        <div className="vocab-card__head">
          <Badge tone={mine ? 'accent' : 'info'}>{t(mine ? 'vocabulary.deck.kindPersonal' : 'vocabulary.deck.kindSystem')}</Badge>
          {deck.level && <Badge tone="info">{deck.level}</Badge>}
          <Badge tone="neutral">{t('vocabulary.decks.wordCount', { count: deck.word_count })}</Badge>
        </div>
        {deck.description && <p className="vocab-lead">{deck.description}</p>}
      </header>
      {mine && <AddWords deckId={deck.id} inDeck={inDeck} />}
      <section className="vocab-section" aria-labelledby="vocab-deck-words">
        <h2 id="vocab-deck-words">{t('vocabulary.deck.words')}</h2>
        {deck.words.length === 0 ? (
          <EmptyState size="sm" headingLevel={3} title={t('vocabulary.deck.empty.title')} description={t(mine ? 'vocabulary.deck.empty.mine' : 'vocabulary.deck.empty.system')} />
        ) : (
          <ul className="vocab-list" aria-label={t('vocabulary.deck.words')}>
            {deck.words.map((e) => {
              const name = e.word?.headword ?? e.user_word?.term ?? ''
              const removeBtn = mine ? (
                <Button variant="ghost" size="sm" onClick={() => removeEntry(e, name)} loading={remove.isPending && remove.variables === refOf(e)}>
                  {t('vocabulary.deck.remove')}
                  {' '}<span className="visually-hidden">{name}</span>
                </Button>
              ) : undefined
              if (e.word) return <WordCard key={refOf(e)} word={e.word} pending={pendingId === e.word.id} onToggle={toggle} extra={removeBtn} />
              if (e.user_word)
                return (
                  <Card as="li" key={refOf(e)} className="vocab-card">
                    <div className="vocab-card__head">
                      <h3 className="vocab-card__word">{e.user_word.term}</h3>
                      {e.user_word.pos && <Badge tone="accent">{e.user_word.pos}</Badge>}
                    </div>
                    <p className="vocab-card__meaning">{e.user_word.meaning}</p>
                    <div className="vocab-card__actions">{removeBtn}</div>
                  </Card>
                )
              return null
            })}
          </ul>
        )}
      </section>
      {remove.isError && <Alert tone="error">{t('vocabulary.deck.failed')}</Alert>}
      {mine && <DeckFormModal deck={deck} open={renaming} onClose={() => setRenaming(false)} />}
      <ConfirmDialog
        open={deleting}
        title={t('vocabulary.deck.deleteTitle')}
        description={t('vocabulary.deck.deleteText', { title: deck.title })}
        confirmLabel={t('vocabulary.deck.delete')}
        destructive
        loading={removeDeck.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={() =>
          removeDeck.mutate(undefined, {
            onSuccess: () => {
              toast.success(t('vocabulary.deck.deleted'))
              navigate('/dashboard/vocabulary/my-words?view=decks', { replace: true })
            },
            onError: () => {
              setDeleting(false)
              toast.error(t('vocabulary.deck.failed'))
            },
          })
        }
      />
    </div>
  )
}
