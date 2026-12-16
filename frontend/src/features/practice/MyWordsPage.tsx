import { useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Play, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { deleteMyWord, type UserWord } from '../../api'
import { useToast } from '../../components/ui'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { AddToDeckMenu } from '../vocabulary/AddToDeckMenu'
import { useMyWords, useVocabMutation, useVocabSettings } from '../vocabulary/hooks'
import { PronounceButton } from '../vocabulary/PronounceButton'
import { useSpeech } from '../vocabulary/useSpeech'
import { ipaText, userWordMeaning } from '../vocabulary/vocabLogic'
import './practice.css'
import './vocabReview.css'
import './deckWords.css'

const PAGE_SIZE = 20
type Sort = 'recent' | 'alpha'

/** Every word the learner has saved, laid out like the words of a deck: pronounce, add to a deck, take out of your words. */
export function MyWordsList({ missed = false, after }: { missed?: boolean; after?: ReactNode }) {
  const { t, locale } = useT()
  const toast = useToast()
  const { settings } = useVocabSettings()
  const speech = useSpeech(settings.accent, settings.speech_rate)
  const [sort, setSort] = useState<Sort>('recent')
  const [page, setPage] = useState(1)
  const [removing, setRemoving] = useState<UserWord | null>(null)
  const words = useMyWords(missed ? { missed: true, page, per_page: PAGE_SIZE } : { sort, page, per_page: PAGE_SIZE })
  const remove = useVocabMutation((id: string) => deleteMyWord(id))
  const rows = words.data?.data ?? []
  const total = (missed ? words.data?.counts.missed : words.data?.counts.total) ?? 0
  const last = words.data?.meta.last_page ?? 1

  const choose = (next: Sort) => {
    setSort(next)
    setPage(1)
  }
  const confirmRemove = () => {
    const word = removing
    if (!word) return
    remove.mutate(word.id, {
      onSuccess: () => {
        setRemoving(null)
        toast.success(t('vocabulary.card.removed', { word: word.term }))
        if (rows.length === 1 && page > 1) setPage(page - 1)
      },
      onError: () => {
        setRemoving(null)
        toast.error(t('vocabulary.card.removeFailed'))
      },
    })
  }

  return (
    <div className="vr-page practice-page">
      <Seo title={t(missed ? 'myWords.missedTitle' : 'myWords.seoTitle')} noindex canonicalPath={false} />
      <Link to={missed ? '/dashboard/practice' : '/dashboard/practice/vocabulary'} className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t(missed ? 'practicePage.title' : 'vocabReview.title')}
      </Link>

      <header className="dw-head">
        <div>
          <h1 className="dw-head__title">{t(missed ? 'practicePage.cards.mistakes.title' : 'vocabReview.words.title')}</h1>
          {words.data && <p className="dw-head__meta">{t(missed ? 'myWords.missedCount' : 'vocabReview.words.count', { count: total })}</p>}
        </div>
        <div className="dw-head__actions">
          <Button to={missed ? '/practice/flashcards?source=missed' : '/practice/flashcards?source=mine'} disabled={total === 0} leftIcon={<Play size={16} aria-hidden="true" />}>
            {t('deckWords.practice')}
          </Button>
        </div>
      </header>

      <Card as="section" className="vr-card" data-hue="violet" aria-label={t(missed ? 'myWords.missedTitle' : 'myWords.listLabel')}>
        <div className="vr-card__head">
          <span />
          {!missed && (
            <div className="vr-pills" role="group" aria-label={t('vocabReview.words.sortLabel')}>
              {(['recent', 'alpha'] as const).map((key) => (
                <button key={key} type="button" className="vr-pill" aria-pressed={sort === key} onClick={() => choose(key)}>
                  {t(key === 'recent' ? 'vocabReview.words.recent' : 'vocabReview.words.alpha')}
                </button>
              ))}
            </div>
          )}
        </div>
        {!speech.supported && <p className="vr-note">{t('vocabulary.review.speechUnavailable')}</p>}
        {words.isPending ? (
          <Skeleton height={220} />
        ) : words.isError ? (
          <QueryError error={words.error} onRetry={() => void words.refetch()} retrying={words.isFetching} />
        ) : rows.length === 0 ? (
          <EmptyState
            className="vr-empty"
            hideIcon
            title={t(missed ? 'myWords.missedEmptyTitle' : 'vocabReview.words.empty.title')}
            description={t(missed ? 'myWords.missedEmptyText' : 'vocabReview.words.empty.text')}
          />
        ) : (
          <>
            <ul className="vr-words">
              {rows.map((uw) => {
                const ipa = uw.word ? ipaText(uw.word, settings.accent) : null
                return (
                  <li key={uw.id} className="vr-word">
                    <PronounceButton word={uw.term} onSpeak={speech.speak} />
                    <div className="vr-word__body">
                      <p className="vr-word__head">
                        <span className="vr-word__term">{uw.term}</span>
                        {uw.pos && <span className="vr-word__pos">{uw.pos}</span>}
                        {ipa && <span className="vr-word__ipa">{ipa}</span>}
                      </p>
                      <p className="vr-word__meaning" lang={locale}>{userWordMeaning(uw, locale)}</p>
                    </div>
                    <div className="dw-row__actions">
                      <AddToDeckMenu wordRef={uw.id} term={uw.term} iconOnly />
                      {!missed && (
                        <Button variant="ghost" size="sm" iconOnly aria-label={`${t('myWords.remove')}: ${uw.term}`} title={t('myWords.remove')} onClick={() => setRemoving(uw)}>
                          <Trash2 size={20} aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
            {last > 1 && (
              <nav className="vr-more" aria-label={t('common.pagination')}>
                <Button variant="secondary" size="sm" iconOnly aria-label={t('myWords.prev')} disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  <ChevronLeft size={18} aria-hidden="true" />
                </Button>
                <span>{t('myWords.page', { page, last })}</span>
                <Button variant="secondary" size="sm" iconOnly aria-label={t('myWords.next')} disabled={page >= last} onClick={() => setPage(page + 1)}>
                  <ChevronRight size={18} aria-hidden="true" />
                </Button>
              </nav>
            )}
          </>
        )}
      </Card>

      {after}

      <ConfirmDialog
        open={removing !== null}
        title={t('myWords.removeTitle')}
        description={t('myWords.removeText', { word: removing?.term ?? '' })}
        confirmLabel={t('myWords.remove')}
        destructive
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={confirmRemove}
      />
    </div>
  )
}

export default function MyWordsPage() {
  return <MyWordsList />
}
