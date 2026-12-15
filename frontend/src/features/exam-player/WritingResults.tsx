import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Sparkles, ShieldCheck } from 'lucide-react'
import {
  giveAiConsent,
  isApiError,
  requestWritingEvaluation,
  retryWritingEvaluation,
  WRITING_CRITERIA,
  type AttemptWriting,
  type FeedbackLanguage,
  type WritingCriteria,
  type WritingTask,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Select } from '../../components/ui/fields'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { bandText } from '../dashboard/format'
import { QUESTION_TYPE_KEY } from '../exams/labels'
import { examKeys, useAiConsent, useAttemptWriting } from './hooks'

/** The error `reason` of a refused request, as the message the student reads. */
function errorKey(error: unknown): MessageKey {
  if (isApiError(error)) {
    switch (error.reason) {
      case 'ai_consent_required':
        return 'exam.writing.error.consent'
      case 'ai_user_limit_reached':
        return 'exam.writing.error.userLimit'
      case 'ai_capacity_reached':
        return 'exam.writing.error.capacity'
      case 'ai_unavailable':
        return 'exam.writing.error.unavailable'
      case 'ai_not_allowed_in_part_test':
        return 'exam.writing.unavailable.ai_not_allowed_in_part_test'
    }
    if (error.status === 429) return 'exam.writing.error.rate'
    if (error.status === 0) return 'exam.writing.error.network'
  }
  return 'exam.writing.error.other'
}

function Criteria({ criteria }: { criteria: WritingCriteria }) {
  const { t, formatNumber } = useT()
  return (
    <dl className="xs-criteria">
      {WRITING_CRITERIA.map((c) => (
        <div key={c}>
          <dt>{t(`exam.writing.criteria.${c}`)}</dt>
          <dd>{formatNumber(criteria[c], { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</dd>
        </div>
      ))}
    </dl>
  )
}

interface CardProps {
  task: WritingTask
  index: number
  busy: boolean
  error: MessageKey | null
  onStart: (retry: boolean) => void
}

function TaskCard({ task, index, busy, error, onStart }: CardProps) {
  const { t } = useT()
  const headingId = `xs-writing-${task.question_id}`
  const { estimate, verified } = task
  const inFlight = task.status === 'PENDING' || task.status === 'PROCESSING'
  return (
    <Card as="section" padding="lg" aria-labelledby={headingId} className="xs-writing">
      <div className="xs-writing__head">
        <h3 id={headingId}>{t('exam.writing.taskN', { n: index + 1 })}</h3>
        <span className="xs-note">{t(QUESTION_TYPE_KEY[task.task_type])}</span>
      </div>
      <p className="xs-writing__words">
        {t('exam.writing.words', { n: task.word_count })}
        {!task.meets_min_words && ` · ${t('exam.writing.belowMin', { min: task.min_words })}`}
      </p>

      {verified ? (
        <div className="xs-eval xs-eval--verified">
          <Badge tone="success" icon={<ShieldCheck size={14} aria-hidden="true" />}>
            {t('exam.writing.verified')}
          </Badge>
          <p className="xs-eval__band">{t('exam.writing.verifiedBand', { band: bandText(verified.band) })}</p>
          <Criteria criteria={verified.criteria} />
          {verified.comment && <p className="xs-eval__text">{verified.comment}</p>}
          <p className="xs-note">{t('exam.writing.verifiedNote')}</p>
        </div>
      ) : estimate && estimate.band !== null && task.status === 'ESTIMATED' ? (
        <div className="xs-eval xs-eval--estimate">
          <Badge tone="warning" icon={<Sparkles size={14} aria-hidden="true" />}>
            {t('exam.writing.estimate')}
          </Badge>
          <p className="xs-eval__band">{t('exam.writing.estimateBand', { band: bandText(estimate.band) })}</p>
          {estimate.criteria && <Criteria criteria={estimate.criteria} />}
          {estimate.feedback && (
            <p className="xs-eval__text" lang={estimate.feedback_language ?? undefined}>
              {estimate.feedback}
            </p>
          )}
          <p className="xs-note">{t('exam.writing.estimateNote')}</p>
        </div>
      ) : inFlight ? (
        <p role="status" className="xs-eval">
          {t('exam.writing.pending')}
        </p>
      ) : task.status === 'FAILED' ? (
        <Alert
          tone="error"
          title={t('exam.writing.failedTitle')}
          action={
            task.can_retry && (
              <Button variant="secondary" loading={busy} onClick={() => onStart(true)}>
                {t('exam.writing.retry')}
              </Button>
            )
          }
        >
          {estimate?.message ?? t('exam.writing.failedText')}
        </Alert>
      ) : task.can_request ? (
        <div className="xs-eval">
          <p className="xs-note">{t('exam.writing.requestNote')}</p>
          <Button variant="secondary" loading={busy} leftIcon={<Sparkles size={16} aria-hidden="true" />} onClick={() => onStart(false)}>
            {t('exam.writing.request')}
          </Button>
        </div>
      ) : (
        task.unavailable_reason && <p className="xs-note">{t(`exam.writing.unavailable.${task.unavailable_reason}`)}</p>
      )}

      {error && (
        <Alert tone="error" role="alert">
          {t(error)}
        </Alert>
      )}
    </Card>
  )
}

/**
 * The Writing section of the result page: one card per task with the AI estimate (always labelled "Estimate") or the
 * examiner's verified score (a distinct "Verified" badge). The first request shows the AI-processing disclosure and
 * asks for consent; nothing is sent before it. Whether a request is offered at all (for example never in a Part Test)
 * is the server's call (`can_request`, `unavailable_reason`).
 */
export function WritingResults({ attemptId }: { attemptId: string }) {
  const { t, locale } = useT()
  const queryClient = useQueryClient()
  const query = useAttemptWriting(attemptId, true)
  const [language, setLanguage] = useState<FeedbackLanguage>(locale)
  const [dialog, setDialog] = useState<{ task: WritingTask; retry: boolean } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, MessageKey>>({})
  const disclosure = useAiConsent(dialog !== null)

  const data = query.data
  if (query.isPending) return <Skeleton variant="card" />
  if (query.isError || !data) {
    return (
      <Alert tone="warning" action={<Button variant="secondary" onClick={() => void query.refetch()}>{t('common.tryAgain')}</Button>}>
        {t('exam.writing.loadFailed')}
      </Alert>
    )
  }

  const consentVersion = data.consent.version
  const replace = (next: WritingTask) =>
    queryClient.setQueryData<AttemptWriting>(examKeys.writing(attemptId), (old) =>
      old ? { ...old, tasks: old.tasks.map((x) => (x.question_id === next.question_id ? next : x)) } : old,
    )

  /** Sends the request; the caller has already made sure the consent exists. Returns false when the server refused. */
  const send = async (task: WritingTask, retry: boolean): Promise<boolean> => {
    setBusyId(task.question_id)
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== task.question_id)))
    try {
      replace(await (retry ? retryWritingEvaluation : requestWritingEvaluation)(attemptId, task.question_id, language))
      return true
    } catch (err) {
      setErrors((prev) => ({ ...prev, [task.question_id]: errorKey(err) }))
      // The server's state is the truth: a consent that is missing, or an evaluation that already exists, is re-read.
      void queryClient.invalidateQueries({ queryKey: examKeys.writing(attemptId) })
      return false
    } finally {
      setBusyId(null)
    }
  }

  const start = (task: WritingTask, retry: boolean) => {
    if (data.consent.required) setDialog({ task, retry })
    else void send(task, retry)
  }

  const agree = async () => {
    if (!dialog) return
    setBusyId(dialog.task.question_id)
    try {
      await giveAiConsent(consentVersion)
    } catch (err) {
      setErrors((prev) => ({ ...prev, [dialog.task.question_id]: errorKey(err) }))
      setBusyId(null)
      setDialog(null)
      return
    }
    const { task, retry } = dialog
    setDialog(null)
    await send(task, retry)
    void queryClient.invalidateQueries({ queryKey: examKeys.writing(attemptId) })
  }

  const canAsk = data.tasks.some((task) => task.can_request || task.can_retry)

  return (
    <section className="xs-writing-results" aria-labelledby="xs-writing-title">
      <h2 id="xs-writing-title" className="xs-h">
        {t('exam.writing.resultTitle')}
      </h2>
      {canAsk && (
        <Select
          label={t('exam.writing.language')}
          value={language}
          onChange={(e) => setLanguage(e.target.value === 'vi' ? 'vi' : 'en')}
          options={[
            { value: 'en', label: t('exam.writing.languageEn') },
            { value: 'vi', label: t('exam.writing.languageVi') },
          ]}
          fieldClassName="xs-writing__lang"
        />
      )}
      {data.tasks.map((task, i) => (
        <TaskCard
          key={task.question_id}
          task={task}
          index={i}
          busy={busyId === task.question_id}
          error={errors[task.question_id] ?? null}
          onStart={(retry) => start(task, retry)}
        />
      ))}
      <ConfirmDialog
        open={dialog !== null}
        title={t('exam.writing.consent.title')}
        confirmLabel={t('exam.writing.consent.agree')}
        cancelLabel={t('exam.writing.consent.cancel')}
        loading={busyId !== null || !disclosure.data}
        onConfirm={() => void agree()}
        onCancel={() => setDialog(null)}
      >
        {disclosure.isError ? (
          <Alert tone="error">{t('exam.writing.consent.loadFailed')}</Alert>
        ) : disclosure.data ? (
          <div className="xs-consent">
            <p className="xs-consent__text">{disclosure.data.disclosure[locale]}</p>
            <p className="xs-note">{t('exam.writing.consent.note')}</p>
          </div>
        ) : (
          <Skeleton variant="rect" height={96} width="100%" />
        )}
      </ConfirmDialog>
    </section>
  )
}
