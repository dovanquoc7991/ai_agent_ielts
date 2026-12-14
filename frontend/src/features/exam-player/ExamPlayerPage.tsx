import { useState } from 'react'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { isApiError, resumeAttempt } from '../../api'
import { AfterLoader } from '../practice/loading/AfterLoader'
import { Button } from '../../components/ui/Button'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import { newClientId } from './clientId'
import { EndedScreen } from './dialogs'
import { ExamPlayer } from './ExamPlayer'
import { ExamPlayerLayout } from './ExamPlayerLayout'
import { outcomeOf } from './useExamSession'
import { attemptResultPath, EXAMS_PATH } from './paths'

/**
 * Route element of the player (no site chrome). Opening it always claims the attempt for this tab (`resume`), which
 * also reloads answers, flags, position and the server deadline after a refresh. An attempt that already ended shows
 * its outcome instead of the exam.
 */
export default function ExamPlayerPage() {
  const { attemptId = '' } = useParams()
  return <ExamAttempt key={attemptId} attemptId={attemptId} />
}

function ExamAttempt({ attemptId }: { attemptId: string }) {
  const [clientId] = useState(newClientId)
  const query = useQuery({
    queryKey: ['exam-player', 'attempt', attemptId],
    queryFn: ({ signal }) => resumeAttempt(attemptId, clientId, signal),
    enabled: attemptId !== '',
    staleTime: Infinity,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  return (
    <AfterLoader pending={query.isPending}>
      <ExamAttemptView query={query} clientId={clientId} />
    </AfterLoader>
  )
}

function ExamAttemptView({ query, clientId }: { query: UseQueryResult<Awaited<ReturnType<typeof resumeAttempt>>>; clientId: string }) {
  const { t } = useT()
  const attempt = query.data

  const seo = <Seo title={t('exam.player.seoTitle')} noindex canonicalPath={false} />

  if (query.isPending) {
    return (
      <ExamPlayerLayout>
        {seo}
        <div className="xp-loading" role="status">
          <span className="visually-hidden">{t('exam.player.loading')}</span>
          <Skeleton variant="title" width="40%" />
          <Skeleton variant="card" />
        </div>
      </ExamPlayerLayout>
    )
  }

  if (query.isError || !attempt) {
    const notFound = isApiError(query.error) && query.error.status === 404
    return (
      <ExamPlayerLayout>
        {seo}
        <ErrorState
          variant={notFound ? '404' : 'inline'}
          title={t('exam.player.loadFailed')}
          message={notFound ? t('exam.player.notFound') : undefined}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={notFound ? undefined : () => void query.refetch()}
          retryLabel={t('common.tryAgain')}
          actions={
            <Button to={EXAMS_PATH} variant="secondary">
              {t('exam.player.backToExams')}
            </Button>
          }
        />
      </ExamPlayerLayout>
    )
  }

  if (attempt.status !== 'IN_PROGRESS' || attempt.content === null) {
    return (
      <ExamPlayerLayout>
        {seo}
        <EndedScreen
          outcome={outcomeOf(attempt.status)}
          resultHref={attemptResultPath(attempt.id)}
          dashboardHref="/dashboard"
        />
      </ExamPlayerLayout>
    )
  }

  return (
    <>
      {seo}
      <ExamPlayer key={attempt.id} attempt={attempt} clientId={clientId} />
    </>
  )
}
