import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronLeft, Copy, MoreVertical, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { cloneVocabDeck, deleteVocabDeck, listVocabDecks, type UserWord, type VocabDeck, type VocabDeckParams } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useToast } from '../../components/ui'
import { ConfirmDialog } from '../../components/ui/Modal'
import { EmptyState } from '../../components/ui/EmptyState'
import { Menu, MenuItem, MenuSeparator } from '../../components/ui/Menu'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { DeckFormModal } from '../vocabulary/DeckFormModal'
import { useMyWords, useVocabMutation, useVocabSettings } from '../vocabulary/hooks'
import { PronounceButton } from '../vocabulary/PronounceButton'
import { useSpeech } from '../vocabulary/useSpeech'
import { ipaText, userWordMeaning } from '../vocabulary/vocabLogic'
import { ReviewBannerArt } from './PracticeArt'
import { PracticeDeckCover } from './PracticeDeckCover'
import './practice.css'
import './vocabReview.css'

const WORD_LIMIT = 6
const DECK_PAGE = 10
type Sort = 'recent' | 'alpha'
type DeckScope = NonNullable<VocabDeckParams['scope']>
type DeckSort = NonNullable<VocabDeckParams['sort']>

function WordRow({ uw, onSpeak }: { uw: UserWord; onSpeak: (word: string) => void }) {
  const { locale } = useT()
  const { settings } = useVocabSettings()
  const ipa = uw.word ? ipaText(uw.word, settings.accent) : null
  return (
    <li className="vr-word">
      <PronounceButton word={uw.term} onSpeak={onSpeak} />
      <div className="vr-word__body">
        <p className="vr-word__head">
          <span className="vr-word__term">{uw.term}</span>
          {uw.pos && <span className="vr-word__pos">{uw.pos}</span>}
          {ipa && <span className="vr-word__ipa">{ipa}</span>}
        </p>
        <p className="vr-word__meaning" lang={locale}>
          {userWordMeaning(uw, locale)}
        </p>
      </div>
    </li>
  )
}

function DeckTile({ deck }: { deck: VocabDeck }) {
  const { t } = useT()
  const toast = useToast()
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const clone = useVocabMutation(() => cloneVocabDeck(deck.id, t('vocabReview.deck.copyTitle', { title: deck.title }).slice(0, 120)))
  const remove = useVocabMutation(() => deleteVocabDeck(deck.id))
  const meta = [t('vocabulary.decks.wordCount', { count: deck.word_count }), deck.level].filter(Boolean).join(' · ')
  const mine = deck.kind === 'PERSONAL'
  const onClone = () =>
    clone.mutate(undefined, {
      onSuccess: () => toast.success(t('vocabReview.deck.cloned')),
      onError: () => toast.error(t('vocabReview.deck.failed')),
    })
  return (
    <li className="vr-deck-item">
      <Link to={`/dashboard/practice/vocabulary/decks/${encodeURIComponent(deck.id)}`} className={deck.cover_url ? 'vr-deck' : 'vr-deck vr-deck--plain'}>
        <PracticeDeckCover url={deck.cover_url} />
        <span className="vr-deck__text">
          <span className="vr-deck__title">{deck.title}</span>
          <span className="vr-deck__meta">{meta}</span>
        </span>
      </Link>
      <Menu
        placement="bottom-end"
        trigger={
          <Button variant="ghost" size="sm" iconOnly className="vr-deck__menu" aria-label={t('vocabReview.deck.menu', { title: deck.title })}>
            <MoreVertical size={18} aria-hidden="true" />
          </Button>
        }
      >
        <MenuItem icon={<Copy size={16} />} onSelect={onClone}>
          {t('vocabReview.deck.clone')}
        </MenuItem>
        {mine && (
          <MenuItem icon={<Pencil size={16} />} onSelect={() => setEditing(true)}>
            {t('vocabulary.deck.rename')}
          </MenuItem>
        )}
        {mine && (
          <MenuItem icon={<Trash2 size={16} />} destructive onSelect={() => setDeleting(true)}>
            {t('vocabulary.deck.delete')}
          </MenuItem>
        )}
      </Menu>
      {mine && <DeckFormModal deck={deck} restoreFocus={false} open={editing} onClose={() => setEditing(false)} />}
      {mine && (
        <ConfirmDialog
          open={deleting}
          title={t('vocabulary.deck.deleteTitle')}
          description={t('vocabulary.deck.deleteText', { title: deck.title })}
          confirmLabel={t('vocabulary.deck.delete')}
          destructive
          restoreFocus={false}
          loading={remove.isPending}
          onCancel={() => setDeleting(false)}
          onConfirm={() =>
            remove.mutate(undefined, {
              onSuccess: () => {
                setDeleting(false)
                toast.success(t('vocabulary.deck.deleted'))
              },
              onError: () => {
                setDeleting(false)
                toast.error(t('vocabReview.deck.failed'))
              },
            })
          }
        />
      )}
    </li>
  )
}

/** Decks 10 per request; every page stays reachable through `fetchNextPage` (meta.last_page). */
function useDeckPages(scope: DeckScope, sort: DeckSort) {
  return useInfiniteQuery({
    // Under the ['vocab', 'decks'] prefix so deck mutations invalidate it.
    queryKey: ['vocab', 'decks', 'practice', { scope, sort }] as const,
    queryFn: ({ pageParam, signal }) => listVocabDecks({ scope, sort, page: pageParam, per_page: DECK_PAGE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
  })
}

/** `/dashboard/practice/vocabulary`: review hub with the learner's words and decks. */
export default function VocabReviewPage() {
  const { t } = useT()
  const [sort, setSort] = useState<Sort>('recent')
  const { settings } = useVocabSettings()
  const speech = useSpeech(settings.accent, settings.speech_rate)
  const words = useMyWords({ sort, page: 1, per_page: WORD_LIMIT })
  const [scope, setScope] = useState<DeckScope>('all')
  const [deckSort, setDeckSort] = useState<DeckSort>('newest')
  const [limit, setLimit] = useState(DECK_PAGE)
  const [creating, setCreating] = useState(false)
  const navigate = useNavigate()
  // `sort=newest` is explicit: without it the server keeps its default (system decks first) order.
  const decks = useDeckPages(scope, deckSort)
  const deckRows = decks.data?.pages.flatMap((p) => p.data) ?? []
  const visibleDecks = deckRows.slice(0, limit)
  const canShowMore = deckRows.length > limit || decks.hasNextPage
  const showMore = () => {
    setLimit(limit + DECK_PAGE)
    if (deckRows.length < limit + DECK_PAGE && decks.hasNextPage) void decks.fetchNextPage()
  }
  const choose = (nextScope: DeckScope, nextSort: DeckSort) => {
    setScope(nextScope)
    setDeckSort(nextSort)
    setLimit(DECK_PAGE)
  }
  const rows = words.data?.data ?? []
  const total = words.data?.counts.total ?? 0
  /** Words that need review now; undefined until the list has loaded. */
  const dueCount = words.data ? (words.data.counts.due ?? 0) : undefined

  return (
    <div className="vr-page practice-page">
      <Seo title={t('vocabReview.seoTitle')} noindex canonicalPath={false} />
      <Link to="/dashboard/practice" className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('vocabReview.back')}
      </Link>

      <header className="vr-banner">
        <div className="vr-banner__text">
          <h1 className="vr-banner__title">{t('vocabReview.title')}</h1>
          <p className="vr-banner__lead">{t('vocabReview.subtitle')}</p>
          <Button to="/practice/flashcards?source=review" leftIcon={<Play size={16} aria-hidden="true" />} disabled={dueCount === 0}>{t('vocabReview.start')}</Button>
          {dueCount === 0 && <p className="vr-banner__hint">{t('vocabReview.noneDue')}</p>}
        </div>
        <ReviewBannerArt className="vr-banner__art" />
      </header>

      <Card as="section" className="vr-card" data-hue="violet" aria-labelledby="vr-words-h">
        <div className="vr-card__head">
          <div>
            <h2 id="vr-words-h" className="vr-card__title">{t('vocabReview.words.title')}</h2>
            {words.data && <p className="vr-card__sub">{t('vocabReview.words.count', { count: total })}</p>}
          </div>
          <div className="vr-card__tools">
            <Button size="sm" to="/practice/flashcards?source=mine" disabled={total === 0} leftIcon={<Play size={16} aria-hidden="true" />}>
              {t('vocabReview.words.practice')}
            </Button>
            <div className="vr-pills" role="group" aria-label={t('vocabReview.words.sortLabel')}>
              {(['recent', 'alpha'] as const).map((key) => (
                <button key={key} type="button" className="vr-pill" aria-pressed={sort === key} onClick={() => setSort(key)}>
                  {t(key === 'recent' ? 'vocabReview.words.recent' : 'vocabReview.words.alpha')}
                </button>
              ))}
            </div>
          </div>
        </div>
        {!speech.supported && <p className="vr-note">{t('vocabulary.review.speechUnavailable')}</p>}
        {speech.state === 'error' && speech.supported && (
          <p className="vr-note" role="status">
            {t('vocabulary.review.speechFailed')}
          </p>
        )}
        {words.isPending ? (
          <Skeleton height={220} />
        ) : words.isError ? (
          <QueryError error={words.error} onRetry={() => void words.refetch()} retrying={words.isFetching} />
        ) : rows.length === 0 ? (
          <EmptyState
            className="vr-empty"
            hideIcon
            title={t('vocabReview.words.empty.title')}
            description={t('vocabReview.words.empty.text')}
          />
        ) : (
          <>
            <ul className="vr-words">
              {rows.map((uw) => (
                <WordRow key={uw.id} uw={uw} onSpeak={speech.speak} />
              ))}
            </ul>
            <div className="vr-card__foot">
              <Link to="/dashboard/practice/vocabulary/words">{t('vocabReview.words.viewAll')}</Link>
              <span>{t('vocabReview.words.showing', { shown: rows.length, total })}</span>
            </div>
          </>
        )}
      </Card>

      <Card as="section" className="vr-card" data-hue="teal" aria-labelledby="vr-decks-h">
        <div className="vr-card__head">
          <h2 id="vr-decks-h" className="vr-card__title">{t('vocabReview.decks.title')}</h2>
          <div className="vr-card__tools">
            <Button size="sm" leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => setCreating(true)}>
              {t('vocabReview.decks.create')}
            </Button>
            <Menu
              className="vr-filter-menu"
              placement="bottom-end"
              trigger={
                <Button variant="secondary" size="sm" className="vr-filter" rightIcon={<ChevronDown size={16} aria-hidden="true" />}>
                  {t('vocabReview.decks.filter.button', { scope: t(`vocabReview.decks.scope.${scope}`), sort: t(`vocabReview.decks.sort.${deckSort}`) })}
                </Button>
              }
            >
              {(['all', 'mine'] as const).map((key) => (
                <MenuItem key={key} checked={scope === key} onSelect={() => choose(key, deckSort)}>
                  {t(`vocabReview.decks.scope.${key}`)}
                </MenuItem>
              ))}
              <MenuSeparator />
              {(['newest', 'alpha', 'words'] as const).map((key) => (
                <MenuItem key={key} checked={deckSort === key} onSelect={() => choose(scope, key)}>
                  {t(`vocabReview.decks.sort.${key}`)}
                </MenuItem>
              ))}
            </Menu>
          </div>
        </div>
        {decks.isPending ? (
          <Skeleton height={140} />
        ) : decks.isError ? (
          <QueryError error={decks.error} onRetry={() => void decks.refetch()} retrying={decks.isFetching} />
        ) : deckRows.length === 0 ? (
          scope === 'mine' ? (
            <EmptyState
              className="vr-empty"
              hideIcon
              title={t('vocabReview.decks.emptyMine.title')}
              description={t('vocabReview.decks.emptyMine.text')}
              action={<Button onClick={() => setCreating(true)}>{t('vocabReview.decks.create')}</Button>}
            />
          ) : (
            <p className="vr-note">{t('vocabReview.decks.empty')}</p>
          )
        ) : (
          <>
            <ul className="vr-decks" id="vr-decks-list" aria-label={t('vocabReview.decks.title')}>
              {visibleDecks.map((d) => (
                <DeckTile key={d.id} deck={d} />
              ))}
            </ul>
            {(canShowMore || visibleDecks.length > DECK_PAGE) && (
              <div className="vr-more">
                {canShowMore && (
                  <Button variant="secondary" size="sm" aria-controls="vr-decks-list" loading={decks.isFetchingNextPage} onClick={showMore}>
                    {t('vocabReview.decks.showMore')}
                  </Button>
                )}
                {visibleDecks.length > DECK_PAGE && (
                  <Button variant="secondary" size="sm" aria-controls="vr-decks-list" onClick={() => setLimit(DECK_PAGE)}>
                    {t('vocabReview.decks.showLess')}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </Card>
      <DeckFormModal open={creating} onClose={() => setCreating(false)} onDone={(d) => navigate(`/dashboard/practice/vocabulary/decks/${encodeURIComponent(d.id)}`)} />
    </div>
  )
}
