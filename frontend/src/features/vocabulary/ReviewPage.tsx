import { useState } from 'react'
import { useMatch } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../api'
import { Button } from '../../components/ui/Button'
import { Emoji } from '../../components/ui/Emoji'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { loadReviewCards, useVocabSettings, type ReviewMode } from './hooks'
import { ReviewOutbox } from './reviewOutbox'
import { ReviewSession } from './ReviewSession'
import { VocabHero, VocabularyNav } from './VocabularyShared'
import './vocabulary.css'

function storage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** `/dashboard/vocabulary/review` (due cards) and `/dashboard/vocabulary/learn` (new cards) share one player. */
export default function ReviewPage() {
  const { t } = useT()
  const mode: ReviewMode = useMatch('/dashboard/vocabulary/learn') ? 'learn' : 'review'
  const qc = useQueryClient()
  const { settings } = useVocabSettings()
  // A new batch (or a new visit) always reads the queue again: the server has no session and answered cards leave it.
  const [round, setRound] = useState(0)
  const query = useQuery({
    queryKey: [...queryKeys.vocabReview.queue(mode), round],
    queryFn: ({ signal }) => loadReviewCards(mode, new ReviewOutbox(storage()).pendingWordIds(), signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: 'always',
  })
  const title = t(mode === 'learn' ? 'vocabulary.review.learnTitle' : 'vocabulary.review.title')
  const other = mode === 'learn' ? 'review' : 'learn'

  const more = () => {
    void qc.removeQueries({ queryKey: queryKeys.vocabReview.queue(mode) })
    setRound((r) => r + 1)
  }

  let body
  if (query.isPending) {
    body = (
      <div className="vocab-stage" data-stack="2" aria-hidden="true">
        <Skeleton variant="card" height={320} />
      </div>
    )
  } else if (query.isError) {
    body = <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
  } else if (query.data.cards.length === 0) {
    const { counts } = query.data.meta
    const goalMet = counts.goal > 0 && counts.new_today >= counts.goal
    const titleKey = goalMet
      ? 'vocabulary.review.empty.goalTitle'
      : mode === 'learn'
        ? 'vocabulary.review.empty.learnTitle'
        : 'vocabulary.review.empty.reviewTitle'
    const textKey = goalMet
      ? 'vocabulary.review.empty.goalText'
      : mode === 'learn'
        ? 'vocabulary.review.empty.learnText'
        : 'vocabulary.review.empty.reviewText'
    const otherCount = mode === 'review' ? counts.new_available : counts.due
    body = (
      <EmptyState
        className="vocab-empty"
        icon={<Emoji name={goalMet ? 'trophy' : mode === 'learn' ? 'sparkles' : 'check-mark-button'} size={48} />}
        title={t(titleKey)}
        description={t(textKey)}
        action={
          <>
            {otherCount > 0 && (
              <Button to={`/dashboard/vocabulary/${other}`}>
                {t(other === 'learn' ? 'vocabulary.review.empty.toLearn' : 'vocabulary.review.empty.toReview', { count: otherCount })}
              </Button>
            )}{' '}
            <Button variant="secondary" to="/dashboard/vocabulary">
              {t('vocabulary.review.empty.browse')}
            </Button>{' '}
            <Button variant="secondary" to="/dashboard/vocabulary/progress">
              {t('vocabulary.review.summary.progress')}
            </Button>
          </>
        }
      />
    )
  } else {
    body = <ReviewSession key={`${mode}-${round}-${query.dataUpdatedAt}`} cards={query.data.cards} meta={query.data.meta} settings={settings} onMore={more} />
  }

  return (
    <div className="vocab-page">
      <Seo title={title} noindex canonicalPath={false} />
      <VocabHero
        title={title}
        lead={t(mode === 'learn' ? 'vocabulary.review.learnLead' : 'vocabulary.review.lead')}
        emoji={mode === 'learn' ? 'light-bulb' : 'brain'}
        hue={mode === 'learn' ? 'sky' : 'teal'}
      />
      <VocabularyNav />
      {body}
    </div>
  )
}
