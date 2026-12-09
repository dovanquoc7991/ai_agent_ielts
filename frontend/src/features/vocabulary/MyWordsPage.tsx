import { useEffect, useRef, useState } from 'react'
import { Pencil, Plus, Settings2, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { deleteMyWord, USER_WORD_SOURCES, USER_WORD_STATES, type UserWord } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { EmptyState } from '../../components/ui/EmptyState'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { Tabs, TabPanel, type TabDef } from '../../components/ui/Tabs'
import { useToast } from '../../components/ui'
import { FilterBar, hasActiveFilters, useListParams } from '../account/FilterBar'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { CustomWordModal } from './CustomWordModal'
import { DeckFormModal } from './DeckFormModal'
import { useMyWords, useVocabDecks, useVocabMutation } from './hooks'
import { SettingsModal } from './SettingsModal'
import { DECK_EMOJI, DECK_HUES, MY_WORDS_PER_PAGE, SOURCE_KEY, STATE_KEY } from './vocabLogic'
import { Pager, VocabHero, VocabularyNav } from './VocabularyShared'
import './vocabulary.css'

function WordRow({ word, highlighted, onEdit, onRemove }: { word: UserWord; highlighted: boolean; onEdit: (w: UserWord) => void; onRemove: (w: UserWord) => void }) {
  const { t } = useT()
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView?.({ block: 'center' })
  }, [highlighted])
  return (
    <Card
      as="li"
      ref={ref}
      className={highlighted ? 'vocab-card vocab-card--highlight' : 'vocab-card'}
      data-state={word.leech ? 'LEECH' : word.suspended ? 'SUSPENDED' : word.state}
    >
      <div className="vocab-card__head">
        <h3 className="vocab-card__word">
          {word.word ? <Link to={`/dashboard/vocabulary/words/${word.word.id}`}>{word.term}</Link> : word.term}
        </h3>
        {word.pos && <Badge tone="accent">{word.pos}</Badge>}
        <Badge tone="info">{t(STATE_KEY[word.state])}</Badge>
        <Badge tone="neutral">{t(SOURCE_KEY[word.source])}</Badge>
        {word.leech && <Badge tone="warning">{t('vocabulary.myWords.row.leech')}</Badge>}
        {word.suspended && <Badge tone="neutral">{t('vocabulary.myWords.row.suspended')}</Badge>}
        {highlighted && <Badge tone="accent">{t('vocabulary.myWords.row.highlighted')}</Badge>}
      </div>
      <p className="vocab-card__meaning">{word.meaning}</p>
      {word.example && (
        <p className="vocab-card__note">
          <strong>{t('vocabulary.myWords.row.example')}: </strong>
          {word.example}
        </p>
      )}
      {word.note && (
        <p className="vocab-card__note">
          <strong>{t('vocabulary.myWords.row.note')}: </strong>
          {word.note}
        </p>
      )}
      {word.kind === 'bank' && !word.word_available && <p className="vocab-card__note">{t('vocabulary.myWords.row.unavailable')}</p>}
      <div className="vocab-card__actions">
        {word.kind === 'custom' && (
          <Button variant="secondary" size="sm" leftIcon={<Pencil size={16} aria-hidden="true" />} onClick={() => onEdit(word)}>
            {t('vocabulary.myWords.row.edit')}
            {' '}<span className="visually-hidden">{word.term}</span>
          </Button>
        )}
        <Button variant="ghost" size="sm" leftIcon={<Trash2 size={16} aria-hidden="true" />} onClick={() => onRemove(word)}>
          {t('vocabulary.myWords.row.remove')}
          {' '}<span className="visually-hidden">{word.term}</span>
        </Button>
      </div>
    </Card>
  )
}

function WordsView() {
  const { t } = useT()
  const toast = useToast()
  const { page, get, set, setPage } = useListParams()
  const state = USER_WORD_STATES.find((s) => s === get('state')) ?? 'all'
  const highlight = get('highlight')
  const query = useMyWords({ state: state === 'all' ? undefined : state, source: get('source') || undefined, q: get('q').trim() || undefined, page, per_page: MY_WORDS_PER_PAGE })
  const [editing, setEditing] = useState<UserWord | null>(null)
  const [adding, setAdding] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [removing, setRemoving] = useState<UserWord | null>(null)
  const remove = useVocabMutation((w: UserWord) => deleteMyWord(w.id))
  const counts = query.data?.counts
  const rows = query.data?.data ?? []
  const filtering = hasActiveFilters(get, ['q', 'source', 'state'])

  const tabs: TabDef[] = [
    { id: 'all', label: t('vocabulary.myWords.states.all'), count: counts?.total },
    ...USER_WORD_STATES.map((s) => ({ id: s, label: t(STATE_KEY[s]), count: counts?.[s] })),
  ]

  return (
    <div className="vocab-section">
      <div className="vocab-head__row">
        <Tabs idPrefix="vocab-state" ariaLabel={t('vocabulary.myWords.states.label')} tabs={tabs} value={state} onChange={(id) => set({ state: id === 'all' ? null : id })} />
        <div className="vocab-card__actions">
          <Button variant="secondary" leftIcon={<Settings2 size={18} aria-hidden="true" />} onClick={() => setSettingsOpen(true)}>
            {t('vocabulary.myWords.settings')}
          </Button>
          <Button leftIcon={<Plus size={18} aria-hidden="true" />} onClick={() => setAdding(true)}>
            {t('vocabulary.myWords.add')}
          </Button>
        </div>
      </div>
      <TabPanel idPrefix="vocab-state" id={state}>
        <div className="vocab-section">
          <FilterBar
            filters={[{ key: 'source', label: t('vocabulary.myWords.filters.source'), options: USER_WORD_SOURCES.map((s) => ({ value: s, label: t(SOURCE_KEY[s]) })) }]}
            searchKey="q"
            searchLabel={t('vocabulary.myWords.search')}
            get={get}
            set={set}
          />
          {counts && (counts.leech > 0 || counts.suspended > 0) && (
            <p className="vocab-counts">{t('vocabulary.myWords.extraCounts', { leech: counts.leech, suspended: counts.suspended })}</p>
          )}
          <p className="visually-hidden" role="status" aria-live="polite">
            {query.isPending || !query.data ? '' : t('vocabulary.myWords.count', { count: query.data.meta.total })}
          </p>
          {query.isPending ? (
            <div className="vocab-list vocab-list--rows" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} variant="card" height={110} />
              ))}
            </div>
          ) : query.isError ? (
            <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
          ) : rows.length === 0 ? (
            filtering ? (
              <EmptyState
                className="vocab-empty"
                icon={<Emoji name="books" size={48} />}
                title={t('vocabulary.myWords.emptyFiltered.title')}
                description={t('vocabulary.myWords.emptyFiltered.text')}
                action={<Button onClick={() => set({ q: null, source: null, state: null, highlight: null })}>{t('common.clearFilters')}</Button>}
              />
            ) : (
              <EmptyState
                className="vocab-empty"
                icon={<Emoji name="sparkles" size={48} />}
                title={t('vocabulary.myWords.empty.title')}
                description={t('vocabulary.myWords.empty.text')}
                action={
                  <>
                    <Button onClick={() => setAdding(true)}>{t('vocabulary.myWords.add')}</Button>{' '}
                    <Button variant="secondary" to="/dashboard/vocabulary">
                      {t('vocabulary.myWords.empty.browse')}
                    </Button>
                  </>
                }
              />
            )
          ) : (
            <>
              <ul className="vocab-list vocab-list--rows" aria-label={t('vocabulary.myWords.listLabel')}>
                {rows.map((w) => (
                  <WordRow key={w.id} word={w} highlighted={highlight === w.id} onEdit={setEditing} onRemove={setRemoving} />
                ))}
              </ul>
              <Pager page={page} pageCount={query.data?.meta.last_page ?? 1} onChange={setPage} />
            </>
          )}
        </div>
      </TabPanel>
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <CustomWordModal open={adding} onClose={() => setAdding(false)} />
      <CustomWordModal key={editing?.id} word={editing ?? undefined} open={editing !== null} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={removing !== null}
        title={t('vocabulary.myWords.delete.title')}
        description={removing ? t('vocabulary.myWords.delete.text', { word: removing.term }) : undefined}
        confirmLabel={t('vocabulary.myWords.delete.confirm')}
        destructive
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() =>
          removing &&
          remove.mutate(removing, {
            onSuccess: () => {
              toast.success(t('vocabulary.myWords.delete.done'))
              setRemoving(null)
            },
            onError: () => {
              setRemoving(null)
              toast.error(t('vocabulary.myWords.delete.failed'))
            },
          })
        }
      />
    </div>
  )
}

function DecksView() {
  const { t } = useT()
  const decks = useVocabDecks()
  const [creating, setCreating] = useState(false)
  const mine = (decks.data?.data ?? []).filter((d) => d.kind === 'PERSONAL')
  return (
    <div className="vocab-section">
      <div className="vocab-head__row">
        <h2 className="vocab-section__title">{t('vocabulary.decks.mine')}</h2>
        <Button leftIcon={<Plus size={18} aria-hidden="true" />} onClick={() => setCreating(true)}>
          {t('vocabulary.decks.new')}
        </Button>
      </div>
      {decks.isPending ? (
        <Skeleton variant="card" height={110} />
      ) : decks.isError ? (
        <QueryError error={decks.error} onRetry={() => void decks.refetch()} retrying={decks.isFetching} />
      ) : mine.length === 0 ? (
        <EmptyState className="vocab-empty" icon={<Emoji name="open-book" size={48} />} title={t('vocabulary.decks.emptyMine.title')} description={t('vocabulary.decks.emptyMine.text')} action={<Button onClick={() => setCreating(true)}>{t('vocabulary.decks.new')}</Button>} />
      ) : (
        <ul className="vocab-list" aria-label={t('vocabulary.decks.mine')}>
          {mine.map((d, i) => (
            <Card as="li" key={d.id} className="vocab-card vocab-deck" data-hue={DECK_HUES[i % DECK_HUES.length]}>
              <span className="vocab-deck__art" aria-hidden="true">
                <Emoji name={DECK_EMOJI[i % DECK_EMOJI.length]} size={36} />
              </span>
              <h3 className="vocab-card__word">
                <Link to={`/dashboard/vocabulary/decks/${d.id}`}>{d.title}</Link>
              </h3>
              {d.description && <p className="vocab-card__meaning">{d.description}</p>}
              <div className="vocab-card__actions">
                <Badge tone="neutral">{t('vocabulary.decks.wordCount', { count: d.word_count })}</Badge>
              </div>
            </Card>
          ))}
        </ul>
      )}
      <DeckFormModal open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}

export default function MyWordsPage() {
  const { t } = useT()
  const { get, set } = useListParams()
  const view = get('view') === 'decks' ? 'decks' : 'words'
  return (
    <div className="vocab-page">
      <Seo title={t('vocabulary.myWords.title')} noindex canonicalPath={false} />
      <VocabHero title={t('vocabulary.myWords.title')} lead={t('vocabulary.myWords.description')} emoji="graduation-cap" hue="teal" />
      <VocabularyNav />
      <Tabs
        idPrefix="vocab-mine"
        ariaLabel={t('vocabulary.myWords.tabs.label')}
        tabs={[
          { id: 'words', label: t('vocabulary.myWords.tabs.words') },
          { id: 'decks', label: t('vocabulary.myWords.tabs.decks') },
        ]}
        value={view}
        onChange={(id) => set({ view: id === 'decks' ? 'decks' : null, state: null, source: null, q: null, highlight: null })}
      />
      <TabPanel idPrefix="vocab-mine" id={view}>
        {view === 'words' ? <WordsView /> : <DecksView />}
      </TabPanel>
    </div>
  )
}
