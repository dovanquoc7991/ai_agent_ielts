import { CEFR_LEVELS } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { Tabs, TabPanel } from '../../components/ui/Tabs'
import { FilterBar, hasActiveFilters, useListParams } from '../account/FilterBar'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Link } from 'react-router'
import { Seo } from '../../seo'
import { useSaveToggle, useVocabDecks, useVocabTopics, useVocabWords } from './hooks'
import { DECK_EMOJI, DECK_HUES, POS_OPTIONS, wordBankParams } from './vocabLogic'
import { Pager, VocabHero, VocabularyNav, WordCard } from './VocabularyShared'
import './vocabulary.css'

type View = 'words' | 'decks'

function ListSkeleton() {
  return (
    <div className="vocab-list" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} variant="card" height={140} />
      ))}
    </div>
  )
}

function WordsView() {
  const { t, locale } = useT()
  const { page, get, set, setPage } = useListParams()
  const params = wordBankParams(get, page)
  const words = useVocabWords(params)
  const topics = useVocabTopics()
  const { toggle, pendingId } = useSaveToggle()
  const filtering = hasActiveFilters(get, ['q', 'topic', 'cefr', 'pos'])
  const rows = words.data?.data ?? []
  const meta = words.data?.meta

  return (
    <div className="vocab-section">
      <FilterBar
        filters={[
          {
            key: 'topic',
            label: t('vocabulary.bank.filters.topic'),
            options: (topics.data ?? []).map((tp) => ({ value: tp.slug, label: locale === 'vi' && tp.name_vi ? tp.name_vi : tp.name_en })),
          },
          { key: 'cefr', label: t('vocabulary.bank.filters.cefr'), options: CEFR_LEVELS.map((l) => ({ value: l, label: l })) },
          { key: 'pos', label: t('vocabulary.bank.filters.pos'), options: POS_OPTIONS.map((p) => ({ value: p, label: p })) },
        ]}
        searchKey="q"
        searchLabel={t('vocabulary.bank.search')}
        get={get}
        set={set}
      />
      <p className="visually-hidden" role="status" aria-live="polite">
        {words.isPending || !meta ? '' : t('vocabulary.bank.count', { count: meta.total })}
      </p>
      {words.isPending ? (
        <ListSkeleton />
      ) : words.isError ? (
        <QueryError error={words.error} onRetry={() => void words.refetch()} retrying={words.isFetching} />
      ) : rows.length === 0 ? (
        filtering ? (
          <EmptyState
            className="vocab-empty"
            icon={<Emoji name="books" size={48} />}
            title={t('vocabulary.bank.empty.title')}
            description={t('vocabulary.bank.empty.text')}
            action={<Button onClick={() => set({ q: null, topic: null, cefr: null, pos: null })}>{t('common.clearFilters')}</Button>}
          />
        ) : (
          <EmptyState className="vocab-empty" icon={<Emoji name="books" size={48} />} title={t('vocabulary.bank.emptyAll.title')} description={t('vocabulary.bank.emptyAll.text')} />
        )
      ) : (
        <>
          <ul className="vocab-list" aria-label={t('vocabulary.bank.listLabel')}>
            {rows.map((w) => (
              <WordCard key={w.id} word={w} pending={pendingId === w.id} onToggle={toggle} />
            ))}
          </ul>
          <Pager page={page} pageCount={meta?.last_page ?? 1} onChange={setPage} />
        </>
      )}
    </div>
  )
}

function DecksView() {
  const { t } = useT()
  const decks = useVocabDecks()
  const system = (decks.data?.data ?? []).filter((d) => d.kind === 'SYSTEM')
  if (decks.isPending) return <ListSkeleton />
  if (decks.isError) return <QueryError error={decks.error} onRetry={() => void decks.refetch()} retrying={decks.isFetching} />
  if (system.length === 0) return <EmptyState className="vocab-empty" icon={<Emoji name="graduation-cap" size={48} />} title={t('vocabulary.bank.decks.empty.title')} description={t('vocabulary.bank.decks.empty.text')} />
  return (
    <ul className="vocab-list" aria-label={t('vocabulary.bank.decks.listLabel')}>
      {system.map((d, i) => (
        <Card as="li" key={d.id} className="vocab-card vocab-deck" data-hue={DECK_HUES[i % DECK_HUES.length]}>
          <span className="vocab-deck__art" aria-hidden="true">
            <Emoji name={DECK_EMOJI[i % DECK_EMOJI.length]} size={36} />
          </span>
          <h3 className="vocab-card__word">
            <Link to={`/dashboard/vocabulary/decks/${d.id}`}>{d.title}</Link>
          </h3>
          {d.description && <p className="vocab-card__meaning">{d.description}</p>}
          <div className="vocab-card__actions">
            {d.level && <Badge tone="info">{d.level}</Badge>}
            <Badge tone="neutral">{t('vocabulary.decks.wordCount', { count: d.word_count })}</Badge>
          </div>
        </Card>
      ))}
    </ul>
  )
}

export default function WordBankPage() {
  const { t } = useT()
  const { get, set } = useListParams()
  const view: View = get('view') === 'decks' ? 'decks' : 'words'
  return (
    <div className="vocab-page">
      <Seo title={t('vocabulary.bank.title')} noindex canonicalPath={false} />
      <VocabHero title={t('vocabulary.bank.title')} lead={t('vocabulary.bank.description')} emoji="books" hue="violet" />
      <VocabularyNav />
      <Tabs
        idPrefix="vocab-bank"
        ariaLabel={t('vocabulary.bank.tabs.label')}
        tabs={[
          { id: 'words', label: t('vocabulary.bank.tabs.words') },
          { id: 'decks', label: t('vocabulary.bank.tabs.decks') },
        ]}
        value={view}
        onChange={(id) => set({ view: id === 'decks' ? 'decks' : null })}
      />
      <TabPanel idPrefix="vocab-bank" id={view}>
        {view === 'words' ? <WordsView /> : <DecksView />}
      </TabPanel>
    </div>
  )
}
