import { useState } from 'react'
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import { ChevronLeft, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { listVocabDecks } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { SearchField } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { DeckFormModal } from '../vocabulary/DeckFormModal'
import { DeckItem, DeckSortMenu, type DeckSort } from './DeckItem'
import './practice.css'
import './vocabReview.css'
import './deckWords.css'

const PAGE_SIZE = 12

/** `/dashboard/practice/vocabulary/decks`: every deck of the learner, with a title search. */
export default function MyDecksPage() {
  const { t } = useT()
  const navigate = useNavigate()
  const [sort, setSort] = useState<DeckSort>('newest')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const q = search.trim()
  const decks = useInfiniteQuery({
    // Under the ['vocab', 'decks'] prefix so deck mutations invalidate it.
    queryKey: ['vocab', 'decks', 'mine', { sort, q }] as const,
    queryFn: ({ pageParam, signal }) => listVocabDecks({ scope: 'mine', sort, ...(q && { q }), page: pageParam, per_page: PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    placeholderData: keepPreviousData,
  })
  const rows = decks.data?.pages.flatMap((p) => p.data) ?? []
  const total = decks.data?.pages[0]?.meta.total ?? 0

  return (
    <div className="vr-page practice-page">
      <Seo title={t('vocabReview.decks.title')} noindex canonicalPath={false} />
      <Link to="/dashboard/practice/vocabulary?tab=decks" className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('vocabReview.title')}
      </Link>

      <header className="dw-head">
        <div>
          <h1 className="dw-head__title">{t('vocabReview.decks.title')}</h1>
          {decks.data && <p className="dw-head__meta">{t('vocabReview.decks.count', { count: total })}</p>}
        </div>
        <div className="dw-head__actions">
          <Button leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => setCreating(true)}>
            {t('vocabReview.decks.create')}
          </Button>
        </div>
      </header>

      <Card as="section" className="vr-card" data-hue="teal" aria-label={t('vocabReview.decks.title')}>
        <div className="vr-search">
          <SearchField label={t('vocabReview.decks.search')} placeholder={t('vocabReview.decks.search')} maxLength={100} onDebouncedChange={setSearch} />
          <DeckSortMenu value={sort} onChange={setSort} />
        </div>
        {decks.isPending ? (
          <Skeleton height={220} />
        ) : decks.isError ? (
          <QueryError error={decks.error} onRetry={() => void decks.refetch()} retrying={decks.isFetching} />
        ) : rows.length === 0 ? (
          <EmptyState
            className="vr-empty"
            hideIcon
            title={t(q ? 'vocabReview.decks.noMatch.title' : 'vocabReview.decks.emptyMine.title')}
            description={q ? t('vocabReview.decks.noMatch.text', { q }) : t('vocabReview.decks.emptyMine.text')}
          />
        ) : (
          <>
            <ul className="vr-decks" id="vr-decks-list" aria-label={t('vocabReview.decks.title')}>
              {rows.map((d) => (
                <DeckItem key={d.id} deck={d} layout="grid" />
              ))}
            </ul>
            {decks.hasNextPage && (
              <div className="vr-more">
                <Button variant="secondary" size="sm" aria-controls="vr-decks-list" loading={decks.isFetchingNextPage} onClick={() => void decks.fetchNextPage()}>
                  {t('vocabReview.decks.showMore')}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
      <DeckFormModal open={creating} onClose={() => setCreating(false)} onDone={(d) => navigate(`/dashboard/practice/vocabulary/decks/${encodeURIComponent(d.id)}`)} />
    </div>
  )
}
