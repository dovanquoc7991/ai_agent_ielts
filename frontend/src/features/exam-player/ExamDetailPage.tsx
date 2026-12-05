import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { isApiError, startAttempt } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Breadcrumb } from '../../components/ui/Breadcrumb'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { Seo } from '../../seo'
import { LoadError } from '../exams/shared'
import { MODE_KEY, MODULE_KEY } from '../exams/labels'
import { newClientId, newIdempotencyKey } from './clientId'
import { ExamInstructions } from './ExamInstructions'
import { useStudentExam } from './hooks'
import { resolveFlags } from './logic/config'
import { isCatalogSkill, onTrial, trialExhausted, trialOf } from './logic/trial'
import { minutesOf } from './logic/rules'
import './exam-student.css'
import '../../pages/pages.css'

type StartProblem = 'entitlement' | 'mode' | 'practiceLimit' | 'rate' | 'network' | 'other'

const PROBLEM_KEY: Record<Exclude<StartProblem, 'entitlement'>, MessageKey> = {
  mode: 'exam.detail.errors.mode',
  practiceLimit: 'exam.detail.errors.practiceLimit',
  rate: 'exam.detail.errors.rate',
  network: 'exam.detail.errors.network',
  other: 'exam.detail.errors.other',
}

function problemOf(err: unknown): StartProblem {
  if (!isApiError(err)) return 'other'
  if (err.status === 403 && err.reason === 'entitlement_required') return 'entitlement'
  if (err.status === 409 && err.reason === 'mode_not_allowed') return 'mode'
  // Branch on the machine-readable reason, never on the message.
  if (err.status === 429) return err.reason === 'practice_start_limit' ? 'practiceLimit' : 'rate'
  if (err.status === 0) return 'network'
  return 'other'
}

/** Exam detail and instructions, with the Start / Continue action and the blocked (no package) state. */
export default function ExamDetailPage() {
  const { t } = useT()
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const query = useStudentExam(slug)
  const exam = query.data

  // One key per page visit: a double click or a retry of the same intent reuses it (server returns the same attempt).
  const [key] = useState(newIdempotencyKey)
  const inFlight = useRef(false)
  const [starting, setStarting] = useState(false)
  const [problem, setProblem] = useState<StartProblem | null>(null)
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
  const blocked = (exam.access !== null && !exam.access.allowed) || problem === 'entitlement'
  const active = exam.active_attempt_id
  const cost = exam.access?.cost ?? 0
  const trial = trialOf(exam.access)
  const usingTrial = onTrial(exam.access)
  const trialText = trial.remaining !== null && trial.total !== null ? t('exam.trial.badge', { left: trial.remaining, total: trial.total }) : t('exam.trial.badgeShort')
  // All the free attempts of the skill are used (also what a refused start means for this account).
  const exhausted = trialExhausted(exam.access) && isCatalogSkill(exam.skill)

  const start = async () => {
    // The ref closes the gap before React re-renders the disabled button (double click, Enter held down).
    if (inFlight.current) return
    inFlight.current = true
    setStarting(true)
    setProblem(null)
    try {
      const { attempt } = await startAttempt(exam.slug, { mode: exam.kind as 'PRACTICE' | 'PART_TEST', client_id: newClientId() }, key)
      void queryClient.invalidateQueries({ queryKey: ['student-exams'] })
      navigate(`/exam/attempts/${attempt.id}`)
    } catch (err) {
      setProblem(problemOf(err))
      inFlight.current = false
      setStarting(false)
    }
  }

  return (
    <div className="stack xs-detail">
      <Seo title={exam.title} noindex canonicalPath={false} />
      <Breadcrumb items={[{ label: t('exam.catalog.title'), to: '/dashboard/exams' }, { label: exam.title }]} />
      <div className="acct-head">
        <h1>{exam.title}</h1>
        <div className="xs-card__badges">
          <Badge tone={exam.kind === 'PART_TEST' ? 'accent' : 'info'}>{t(MODE_KEY[exam.kind])}</Badge>
          <Badge variant="outline">{t(MODULE_KEY[exam.module])}</Badge>
        </div>
      </div>

      <dl className="xs-facts">
        <div>
          <dt>{t('exam.detail.questions')}</dt>
          <dd>{exam.question_count}</dd>
        </div>
        <div>
          <dt>{t('exam.detail.time')}</dt>
          <dd>{timed ? t('exam.detail.minutes', { n: minutesOf(exam.time_limit_seconds ?? 0) }) : t('exam.detail.noLimit')}</dd>
        </div>
        {exam.access && (
          <div>
            <dt>{t('exam.detail.access')}</dt>
            <dd>{usingTrial || exhausted ? trialText : cost > 0 ? t('exam.detail.cost', { cost }) : t('exam.detail.included')}</dd>
          </div>
        )}
      </dl>

      {active && (
        <Alert tone="info" title={t('exam.detail.activeTitle')} action={<Button to={`/exam/attempts/${active}`}>{t('exam.catalog.continue')}</Button>}>
          {t('exam.detail.activeText')}
        </Alert>
      )}

      {blocked && !active && exhausted && isCatalogSkill(exam.skill) && (
        <Alert
          tone="warning"
          title={t('exam.trial.exhaustedTitle', { total: trial.total ?? 0, skill: t(`exam.catalog.skills.${exam.skill}`) })}
          action={
            <Button to="/packages" variant="primary">
              {t('exam.trial.buy')}
            </Button>
          }
        >
          {t('exam.trial.exhaustedText')}
        </Alert>
      )}
      {blocked && !active && !exhausted && (
        <Alert
          tone="warning"
          title={t('exam.detail.blockedTitle')}
          action={
            <Button to="/packages" variant="primary">
              {t('exam.detail.viewPackages')}
            </Button>
          }
        >
          {t('exam.detail.blockedText')}
        </Alert>
      )}
      {problem !== null && problem !== 'entitlement' && <Alert tone="error">{t(PROBLEM_KEY[problem])}</Alert>}

      <ExamInstructions exam={exam} />

      {!active && !blocked && (
        <div className="xs-start">
          {needsAck && <Checkbox label={t('exam.detail.ackOnce')} checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />}
          {usingTrial ? (
            <p className="xs-note">
              {t('exam.trial.startNote')} <Link to="/packages">{t('exam.trial.seePackages')}</Link>
            </p>
          ) : (
            cost > 0 && <p className="xs-note">{t('exam.detail.costNote', { cost })}</p>
          )}
          <Button size="lg" onClick={() => void start()} loading={starting} disabled={starting || (needsAck && !acknowledged)}>
            {t('exam.detail.start')}
          </Button>
        </div>
      )}
    </div>
  )
}
