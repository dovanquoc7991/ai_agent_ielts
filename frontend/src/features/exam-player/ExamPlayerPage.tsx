import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { isApiError, resumeAttempt, submitAttempt } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import { newClientId } from './clientId'
import { EndedScreen } from './dialogs'
import { ExamPlayer } from './ExamPlayer'
import { ExamPlayerLayout } from './ExamPlayerLayout'
import { isEntitlementRequired } from './mediaContext'
import { outcomeOf } from './useExamSession'
import { attemptResultPath, EXAMS_PATH } from './paths'

/**
 * The package no longer covers this exam, so the attempt cannot be reopened (resume is refused and nothing is claimed).
 * The contract keeps submit open on purpose: a plain submit (no answers, so no client id) scores what was already saved.
 */
function PackageLapsed({ attemptId }: { attemptId: string }) {
  const { t } = useT()
  const [phase, setPhase] = useState<'idle' | 'busy' | 'failed'>('idle')
  const [outcome, setOutcome] = useState<ReturnType<typeof outcomeOf> | null>(null)

  const submitSaved = async () => {
    setPhase('busy')
    try {
      const result = await submitAttempt(attemptId, {})
      setOutcome(outcomeOf(result.attempt.status))
    } catch {
      setPhase('failed')
    }
  }

  if (outcome) return <EndedScreen outcome={outcome} resultHref={attemptResultPath(attemptId)} dashboardHref="/dashboard" />
  return (
    <div className="xp-ended">
      <Alert
        tone="warning"
        title={t('exam.player.entitlementTitle')}
        action={
          <Button to="/packages" variant="primary">
            {t('exam.detail.viewPackages')}
          </Button>
        }
      >
        {t('exam.player.entitlementText')} {t('exam.player.submitSavedText')}
      </Alert>
      {phase === 'failed' && <Alert tone="error">{t('exam.player.submitSavedFailed')}</Alert>}
      <Button variant="secondary" loading={phase === 'busy'} disabled={phase === 'busy'} onClick={() => void submitSaved()}>
        {t('exam.player.submitSaved')}
      </Button>
      <Button to={EXAMS_PATH} variant="secondary">
        {t('exam.player.backToExams')}
      </Button>
    </div>
  )
}

/**
 * Route element of the player (no site chrome). Opening it always claims the attempt for this tab (`resume`), which
 * also reloads answers, flags, position and the server deadline after a refresh. An attempt that already ended shows
 * its outcome instead of the exam.
 */
export default function ExamPlayerPage() {
  const { t } = useT()
  const { attemptId = '' } = useParams()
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

  if (isEntitlementRequired(query.error)) {
    return (
      <ExamPlayerLayout>
        {seo}
        <PackageLapsed attemptId={attemptId} />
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
