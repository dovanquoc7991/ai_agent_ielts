import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import {
  getAdminRecordingPlayback,
  getSpeakingSubmission,
  purgeRecording,
  scoreSpeakingSubmission,
  SPEAKING_CRITERIA,
  type AdminSpeakingRecord,
  type AdminSpeakingSubmission,
  type AdminSpeakingTake,
  type SpeakingCriterion,
} from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { Textarea, TextField } from '../../components/ui/fields'
import { adminKeys } from '../../features/admin/keys'
import { AdminPageHeader, AdminSeo, formatDateTime } from '../../features/admin/ui'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { parseCriterion } from '../../features/admin/writingScore'
import { bandText } from '../../features/dashboard/format'
import { formatClock } from '../../features/exam-player/logic/timer'
import { QUESTION_TYPE_KEY } from '../../features/exams/labels'
import { LoadError } from '../../features/exams/shared'
import { RecordingPlayer } from '../../features/speaking/RecordingPlayer'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

const COMMENT_MAX = 5000

type Scores = Record<SpeakingCriterion, string>
const EMPTY: Scores = { fluency_coherence: '', lexical_resource: '', grammatical_range: '', pronunciation: '' }

/** A take whose audio can still be heard and purged. */
const hasAudio = (take: AdminSpeakingTake) => take.deleted_at === null && (take.status === 'COMPLETE' || take.status === 'INTERRUPTED')

function RecordRow({ record }: { record: AdminSpeakingRecord }) {
  const { t } = useT()
  const verified = record.source === 'EXAMINER' && record.status === 'VERIFIED'
  return (
    <li className="adm-writing__record">
      <p>
        {record.status === 'SUPERSEDED' && <Badge tone="neutral">{t('adminSpeaking.superseded')}</Badge>}{' '}
        {verified && <Badge tone="success">{t('adminSpeaking.verified')}</Badge>}{' '}
        {record.band !== null && t('adminSpeaking.bandValue', { band: bandText(record.band) })}
        <span className="adm-note"> · {formatDateTime(record.evaluated_at ?? record.created_at)}</span>
      </p>
      {record.criteria && (
        <ul className="adm-writing__criteria">
          {SPEAKING_CRITERIA.map((c) => (
            <li key={c}>
              {t(`exam.speaking.criteria.${c}`)}: <strong>{record.criteria?.[c]}</strong>
            </li>
          ))}
        </ul>
      )}
      {record.examiner_comments && <p className="adm-writing__text">{record.examiner_comments}</p>}
    </li>
  )
}

function TakeRow({ take, onPurge }: { take: AdminSpeakingTake; onPurge: () => void }) {
  const { t } = useT()
  return (
    <li className="adm-speaking__take">
      <p>
        <strong>{t('adminSpeaking.takeN', { n: take.take_no })}</strong> <Badge tone={take.status === 'COMPLETE' ? 'success' : 'neutral'}>{t(`adminSpeaking.recordingStatus.${take.status}`)}</Badge>{' '}
        {take.evaluated && <Badge tone="accent">{t('adminSpeaking.evaluatedTake')}</Badge>}
      </p>
      <p className="adm-note">
        {take.duration_ms !== null && `${formatClock(Math.round(take.duration_ms / 1000))} · `}
        {take.failure_code && `${take.failure_code} · `}
        {take.deleted_at ? t('adminSpeaking.deletedAt', { date: formatDateTime(take.deleted_at), reason: take.deleted_reason ?? '-' }) : take.retain_until && t('adminSpeaking.retainUntil', { date: formatDateTime(take.retain_until) })}
      </p>
      {take.can_play && <RecordingPlayer speedControl load={() => getAdminRecordingPlayback(take.id)} label={t('adminSpeaking.listen', { n: take.take_no })} />}
      {hasAudio(take) && (
        <div>
          <Button variant="ghost" size="sm" onClick={onPurge}>
            {t('adminSpeaking.purge.action', { n: take.take_no })}
          </Button>
        </div>
      )}
    </li>
  )
}

function ScoreForm({ submission }: { submission: AdminSpeakingSubmission }) {
  const { t } = useT()
  const [scores, setScores] = useState<Scores>(EMPTY)
  const [comment, setComment] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const rescoring = submission.records.some((r) => r.source === 'EXAMINER' && r.status === 'VERIFIED')

  const save = useAdminMutation((body: Parameters<typeof scoreSpeakingSubmission>[1]) => scoreSpeakingSubmission(submission.submission_id, body), {
    success: (data) => t('adminSpeaking.saved', { band: bandText(data.band) }),
    onError: (err) => setErrors(fieldErrors(err)),
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    const parsed: Partial<Record<SpeakingCriterion, number>> = {}
    for (const c of SPEAKING_CRITERIA) {
      const n = parseCriterion(scores[c])
      if (n === null) next[`criteria.${c}`] = t('adminSpeaking.criterionInvalid')
      else parsed[c] = n
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    save.mutate({ criteria: parsed as Record<SpeakingCriterion, number>, ...(comment.trim() !== '' ? { comment: comment.trim() } : {}) })
  }

  return (
    <Card as="section" padding="lg" aria-labelledby="adm-score-title">
      <form onSubmit={submit} noValidate className="stack">
        <h2 id="adm-score-title">{t('adminSpeaking.scoreTitle')}</h2>
        <p className="adm-note">{t('adminSpeaking.scoreHint')}</p>
        {rescoring && <p className="adm-note">{t('adminSpeaking.rescoreNote')}</p>}
        <div className="adm-writing__scores">
          {SPEAKING_CRITERIA.map((c) => (
            <TextField
              key={c}
              type="number"
              min={0}
              max={9}
              step={0.5}
              label={t(`exam.speaking.criteria.${c}`)}
              value={scores[c]}
              error={errors[`criteria.${c}`]}
              onChange={(e) => setScores((prev) => ({ ...prev, [c]: e.target.value }))}
            />
          ))}
        </div>
        <Textarea
          label={t('adminSpeaking.comment')}
          hint={t('adminSpeaking.commentHint')}
          maxLength={COMMENT_MAX}
          rows={5}
          value={comment}
          error={errors.comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <div>
          <Button type="submit" variant="primary" loading={save.isPending} disabled={save.throttle.locked}>
            {t('adminSpeaking.submit')}
          </Button>
        </div>
      </form>
    </Card>
  )
}

/** ADMIN-only: one Speaking answer (cue card, every take with a player, history) and the four-criteria form that submits a verified score. */
export default function AdminSpeakingSubmissionPage() {
  const { t } = useT()
  const { id = '' } = useParams()
  const query = useQuery({ queryKey: adminKeys.detail('speaking', id), queryFn: ({ signal }) => getSpeakingSubmission(id, signal), enabled: id !== '' })
  const [purging, setPurging] = useState<AdminSpeakingTake | null>(null)
  const purge = useAdminMutation((takeId: string) => purgeRecording(takeId), { success: t('adminSpeaking.purge.done') })
  const data = query.data

  if (query.isPending) {
    return (
      <div className="stack" role="status">
        <span className="visually-hidden">{t('common.loading')}</span>
        <Skeleton variant="title" width="40%" />
        <Skeleton variant="card" />
      </div>
    )
  }
  if (query.isError || !data) return <LoadError error={query.error} onRetry={() => void query.refetch()} />

  const { task } = data
  return (
    <div className="stack">
      <AdminSeo title={t('adminSpeaking.detailTitle')} />
      <AdminPageHeader
        title={t('adminSpeaking.detailTitle')}
        description={`${data.exam.title} · ${t(QUESTION_TYPE_KEY[task.question_type])}`}
        breadcrumb={[{ label: t('adminSpeaking.title'), to: '/admin/speaking' }, { label: t('adminSpeaking.detailTitle') }]}
      />
      <p>{t('adminSpeaking.student', { name: data.student.name })}</p>
      <Card as="section" padding="lg" aria-labelledby="adm-prompt-title">
        <h2 id="adm-prompt-title">{task.part === 2 ? t('exam.speaking.cueCard') : t('adminSpeaking.prompt')}</h2>
        <div lang="en" className="adm-writing__text">
          {task.topic && <p className="adm-note">{t('exam.speaking.topic', { topic: task.topic })}</p>}
          <p>{task.prompt}</p>
          {task.bullets && task.bullets.length > 0 && (
            <>
              <p>{t('exam.speaking.youShouldSay')}</p>
              <ul>
                {task.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Card>
      <Card as="section" padding="lg" aria-labelledby="adm-takes-title">
        <h2 id="adm-takes-title">{t('adminSpeaking.recordings')}</h2>
        <p className="adm-note">{t('adminSpeaking.recordingsHint')}</p>
        {data.takes.length === 0 ? (
          <p className="adm-note">{t('adminSpeaking.noRecordings')}</p>
        ) : (
          <ul className="adm-writing__records">
            {data.takes.map((take) => (
              <TakeRow key={take.id} take={take} onPurge={() => setPurging(take)} />
            ))}
          </ul>
        )}
      </Card>
      <Card as="section" padding="lg" aria-labelledby="adm-records-title">
        <h2 id="adm-records-title">{t('adminSpeaking.records')}</h2>
        {data.records.length === 0 ? (
          <p className="adm-note">{t('adminSpeaking.noRecords')}</p>
        ) : (
          <ul className="adm-writing__records">
            {data.records.map((r) => (
              <RecordRow key={r.id} record={r} />
            ))}
          </ul>
        )}
      </Card>
      <ScoreForm submission={data} />
      <ConfirmDialog
        open={purging !== null}
        title={t('adminSpeaking.purge.title', { n: purging?.take_no ?? 0 })}
        confirmLabel={t('adminSpeaking.purge.confirm')}
        cancelLabel={t('adminSpeaking.purge.cancel')}
        destructive
        loading={purge.isPending}
        onConfirm={() => purging && purge.mutate(purging.id, { onSettled: () => setPurging(null) })}
        onCancel={() => setPurging(null)}
      >
        <p>{t('adminSpeaking.purge.text')}</p>
      </ConfirmDialog>
    </div>
  )
}
