import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { gatedStateOf, isApiError, isBundleLocked, isQuotaLocked, queryKeys, quotaRefusalOf, startAttempt, type BundleRef, type QuotaKind, type QuotaRefusal } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import { LoadError } from '../exams/shared'
import { SKILL_KEY } from '../exams/labels'
import { QuotaExceededNotice } from '../plan/QuotaExceededNotice'
import { useMyPlan } from '../plan/usePlan'
import { newClientId, newIdempotencyKey } from './clientId'
import { BundleLinks, bundlesOfRefusal } from './BundleLock'
import { ExamInstructions } from './ExamInstructions'
import { LastResultNote } from './LastResultNote'
import { useStudentExam } from './hooks'
import { quotaFromPlan, START_PROBLEM_KEY as PROBLEM_KEY, startProblemOf as problemOf, type StartProblem } from './startProblems'
import { resolveFlags } from './logic/config'
import { minutesOf } from './logic/rules'
import './exam-student.css'
import '../../pages/pages.css'

/** Exam detail and instructions, with the Start / Continue action and the monthly-limit state (ADR-018). */
export default function ExamDetailPage() {
  const { t, formatDate } = useT()
  const { slug = '' } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const query = useStudentExam(slug)
  const exam = query.data

  // One key per page visit: a double click or a retry of the same intent reuses it (server returns the same attempt).
  const [key] = useState(newIdempotencyKey)
  const inFlight = useRef(false)
  const [starting, setStarting] = useState(false)
  const [problem, setProblem] = useState<StartProblem | null>(null)
  const [refusal, setRefusal] = useState<QuotaRefusal | null>(null)
  const [refusedBundles, setRefusedBundles] = useState<BundleRef[]>([])
  const plan = useMyPlan().data
  const [acknowledged, setAcknowledged] = useState(false)

  if (query.isPending) {
    return (
      <div className="stack" role="status">
        <span className="visually-hidden">{t('common.loading')}</span>
        <Skeleton variant="title" width="50%" />
        <Skeleton variant="card" />
      </div>
    )
  }
  if (query.isError || !exam) return <LoadError error={query.error} onRetry={() => void query.refetch()} />

  const timed = exam.time_limit_seconds !== null
  const flags = resolveFlags(exam.config, timed)
  const needsAck = !flags.audio.replayAllowed && exam.sections.some((s) => s.skill === 'LISTENING')
  const active = exam.active_attempt_id
  // Out of this month's starts (catalog flag or a refused start); a running attempt can always be continued.
  // "Start over" from the Library (?restart=1): the start abandons the attempt in progress and starts a new one.
  const restarting = searchParams.get('restart') === '1' && active !== null
  // A scheduled exam can be started only while open; an attempt already in progress can always be continued.
  const scheduleState = exam.schedule?.state ?? gatedStateOf(exam.access)
  const scheduleBlocked = scheduleState === 'UPCOMING' || scheduleState === 'CLOSED' || problem === 'notOpen' || problem === 'closed'
  const canStart = (!active || restarting) && !scheduleBlocked
  const blocked = canStart && (isQuotaLocked(exam.access) || problem === 'quota')
  const bundleLocked = canStart && (isBundleLocked(exam.access) || problem === 'bundle')
  const kind: QuotaKind = exam.kind
  const quota = plan?.quotas[kind]

  const start = async () => {
    // The ref closes the gap before React re-renders the disabled button (double click, Enter held down).
    if (inFlight.current) return
    inFlight.current = true
    setStarting(true)
    setProblem(null)
    try {
      const { attempt } = await startAttempt(exam.slug, { mode: exam.kind, client_id: newClientId(), ...(restarting ? { restart: true } : {}) }, key)
      void queryClient.invalidateQueries({ queryKey: ['student-exams'] })
      void queryClient.invalidateQueries({ queryKey: queryKeys.me.plan })
      navigate(`/exam/attempts/${attempt.id}`)
    } catch (err) {
      const next = problemOf(err)
      setProblem(next)
      if (next === 'bundle') setRefusedBundles(bundlesOfRefusal(err))
      if (next === 'quota' && isApiError(err)) {
        setRefusal(quotaRefusalOf(err.data))
        void queryClient.invalidateQueries({ queryKey: queryKeys.me.plan })
      }
      inFlight.current = false
      setStarting(false)
    }
  }

  return (
    <div className="stack xs-detail">
      <Seo title={exam.title} noindex canonicalPath={false} />
      <h1 className="xs-title">{exam.title}</h1>
      <div className="xs-card__badges">
        {/* The exam's own flag, as on its Library card: the skill, or "Full test" for a full mock. */}
        <Badge tone="accent">{exam.kind === 'FULL_MOCK' || exam.skill === null ? t('library.tags.fullTest') : t(SKILL_KEY[exam.skill])}</Badge>
      </div>
      {exam.last_result && <LastResultNote result={exam.last_result} />}

      <dl className="xs-facts">
        <div>
          <dt>{t('exam.detail.questions')}</dt>
          <dd>{exam.question_count}</dd>
        </div>
        <div>
          <dt>{t('exam.detail.time')}</dt>
          <dd>{timed ? t('exam.detail.minutes', { n: minutesOf(exam.time_limit_seconds ?? 0) }) : t('exam.detail.noLimit')}</dd>
        </div>
        {quota && (
          <div>
            <dt>{t('plan.thisMonth')}</dt>
            <dd>{quota.remaining === null ? t(`plan.unlimited.${kind}`) : t(`plan.remaining.${kind}`, { count: quota.remaining })}</dd>
          </div>
        )}
      </dl>

      {active && (
        <Alert tone="info" title={t('exam.detail.activeTitle')} action={<Button to={`/exam/attempts/${active}`}>{t('exam.catalog.continue')}</Button>}>
          {t('exam.detail.activeText')}
        </Alert>
      )}

      {(scheduleState === 'UPCOMING' || problem === 'notOpen') && (
        <Alert tone="info" title={t('exam.schedule.upcomingTitle')}>
          {exam.schedule?.starts_at
            ? t('exam.schedule.upcomingText', { date: formatDate(exam.schedule.starts_at, { dateStyle: 'medium', timeStyle: 'short' }) })
            : t('exam.schedule.upcomingTextNoDate')}
        </Alert>
      )}
      {(scheduleState === 'CLOSED' || problem === 'closed') && (
        <Alert tone="warning" title={t('exam.schedule.closedTitle')}>
          {exam.schedule?.ends_at
            ? t('exam.schedule.closedText', { date: formatDate(exam.schedule.ends_at, { dateStyle: 'medium', timeStyle: 'short' }) })
            : t('exam.schedule.closedTextNoDate')}
        </Alert>
      )}
      {bundleLocked && (
        <Alert tone="info" title={t('bundles.exam.lockedTitle')} action={<BundleLinks bundles={exam.bundle_required?.bundles ?? refusedBundles} />}>
          {t('bundles.exam.lockedText')}
        </Alert>
      )}
      {blocked && <QuotaExceededNotice kind={kind} quota={refusal ?? quotaFromPlan(plan, kind)} />}
      {problem !== null && problem !== 'quota' && problem !== 'notOpen' && problem !== 'closed' && <Alert tone="error">{t(PROBLEM_KEY[problem])}</Alert>}

      <ExamInstructions exam={exam} />

      <div className="xs-start xs-start--centered">
        {canStart && !blocked && !bundleLocked && restarting && <p className="xs-note">{t('exam.detail.restartNote')}</p>}
        {canStart && !blocked && !bundleLocked && needsAck && (
          <Checkbox label={t('exam.detail.ackOnce')} checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
        )}
        <div className="xs-start__actions">
          <Button to="/dashboard/library" variant="secondary" size="lg">
            {t('exam.detail.backToLibrary')}
          </Button>
          {canStart && !blocked && !bundleLocked && (
            <Button size="lg" onClick={() => void start()} loading={starting} disabled={starting || (needsAck && !acknowledged)}>
              {restarting ? t('exam.detail.restart') : t('exam.detail.start')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
