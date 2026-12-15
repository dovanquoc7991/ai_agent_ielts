import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import {
  getWritingSubmission,
  scoreWritingSubmission,
  WRITING_CRITERIA,
  type AdminWritingRecord,
  type AdminWritingSubmission,
  type WritingCriterion,
} from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Skeleton } from '../../components/ui/Skeleton'
import { Textarea, TextField } from '../../components/ui/fields'
import { adminKeys } from '../../features/admin/keys'
import { AdminPageHeader, AdminSeo, formatDateTime } from '../../features/admin/ui'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { parseCriterion } from '../../features/admin/writingScore'
import { bandText } from '../../features/dashboard/format'
import { QUESTION_TYPE_KEY } from '../../features/exams/labels'
import { LoadError } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

const COMMENT_MAX = 5000

type Scores = Record<WritingCriterion, string>
const EMPTY: Scores = { task_response: '', coherence_cohesion: '', lexical_resource: '', grammatical_range: '' }

function RecordRow({ record }: { record: AdminWritingRecord }) {
  const { t } = useT()
  const superseded = record.status === 'SUPERSEDED'
  const verified = record.source === 'EXAMINER' && record.status === 'VERIFIED'
  const failed = record.evaluation_status === 'FAILED'
  return (
    <li className="adm-writing__record">
      <p>
        {superseded && <Badge tone="neutral">{t('adminWriting.superseded')}</Badge>}{' '}
        {verified ? <Badge tone="success">{t('adminWriting.verified')}</Badge> : record.source === 'AI' && <Badge tone="warning">{t('adminWriting.estimate')}</Badge>}{' '}
        {failed ? t('adminWriting.failedValue', { code: record.error_code ?? '-' }) : record.band !== null && t('adminWriting.bandValue', { band: bandText(record.band) })}
        <span className="adm-note"> · {formatDateTime(record.evaluated_at ?? record.created_at)}</span>
      </p>
      {record.criteria && (
        <ul className="adm-writing__criteria">
          {WRITING_CRITERIA.map((c) => (
            <li key={c}>
              {t(`exam.writing.criteria.${c}`)}: <strong>{record.criteria?.[c]}</strong>
            </li>
          ))}
        </ul>
      )}
      {(record.feedback ?? record.examiner_comments) && <p className="adm-writing__text">{record.feedback ?? record.examiner_comments}</p>}
    </li>
  )
}

function ScoreForm({ submission }: { submission: AdminWritingSubmission }) {
  const { t } = useT()
  const [scores, setScores] = useState<Scores>(EMPTY)
  const [comment, setComment] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const rescoring = submission.records.some((r) => r.source === 'EXAMINER' && r.status === 'VERIFIED')

  const save = useAdminMutation(
    (body: Parameters<typeof scoreWritingSubmission>[1]) => scoreWritingSubmission(submission.submission_id, body),
    {
      success: (data) => t('adminWriting.saved', { band: bandText(data.band) }),
      onError: (err) => setErrors(fieldErrors(err)),
    },
  )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    const parsed: Partial<Record<WritingCriterion, number>> = {}
    for (const c of WRITING_CRITERIA) {
      const n = parseCriterion(scores[c])
      if (n === null) next[`criteria.${c}`] = t('adminWriting.criterionInvalid')
      else parsed[c] = n
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    save.mutate({ criteria: parsed as Record<WritingCriterion, number>, ...(comment.trim() !== '' ? { comment: comment.trim() } : {}) })
  }

  return (
    <Card as="section" padding="lg" aria-labelledby="adm-score-title">
      <form onSubmit={submit} noValidate className="stack">
        <h2 id="adm-score-title">{t('adminWriting.scoreTitle')}</h2>
        <p className="adm-note">{t('adminWriting.scoreHint')}</p>
        {rescoring && <p className="adm-note">{t('adminWriting.rescoreNote')}</p>}
        <div className="adm-writing__scores">
          {WRITING_CRITERIA.map((c) => (
            <TextField
              key={c}
              type="number"
              min={0}
              max={9}
              step={0.5}
              label={t(`exam.writing.criteria.${c}`)}
              value={scores[c]}
              error={errors[`criteria.${c}`]}
              onChange={(e) => setScores((prev) => ({ ...prev, [c]: e.target.value }))}
            />
          ))}
        </div>
        <Textarea
          label={t('adminWriting.comment')}
          hint={t('adminWriting.commentHint')}
          maxLength={COMMENT_MAX}
          rows={5}
          value={comment}
          error={errors.comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <div>
          <Button type="submit" variant="primary" loading={save.isPending} disabled={save.throttle.locked}>
            {t('adminWriting.submit')}
          </Button>
        </div>
      </form>
    </Card>
  )
}

/** ADMIN-only: one submission (task, essay, evaluation history) and the criteria form that submits a verified score. */
export default function AdminWritingSubmissionPage() {
  const { t } = useT()
  const { id = '' } = useParams()
  const query = useQuery({ queryKey: adminKeys.detail('writing', id), queryFn: ({ signal }) => getWritingSubmission(id, signal), enabled: id !== '' })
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

  return (
    <div className="stack">
      <AdminSeo title={t('adminWriting.detailTitle')} />
      <AdminPageHeader
        title={t('adminWriting.detailTitle')}
        description={`${data.exam.title} · ${t(QUESTION_TYPE_KEY[data.task.task_type])}`}
        breadcrumb={[{ label: t('adminWriting.title'), to: '/admin/writing' }, { label: t('adminWriting.detailTitle') }]}
      />
      <p>{t('adminWriting.student', { name: data.student.name })}</p>
      <Card as="section" padding="lg" aria-labelledby="adm-prompt-title">
        <h2 id="adm-prompt-title">{t('adminWriting.prompt')}</h2>
        <p className="adm-writing__text" lang="en">
          {data.task.prompt}
        </p>
      </Card>
      <Card as="section" padding="lg" aria-labelledby="adm-essay-title">
        <h2 id="adm-essay-title">{t('adminWriting.essay')}</h2>
        <p className="adm-note">{t('adminWriting.words', { n: data.word_count, min: data.task.min_words })}</p>
        <div className="adm-writing__essay" lang="en" tabIndex={0}>
          {data.essay}
        </div>
      </Card>
      <Card as="section" padding="lg" aria-labelledby="adm-records-title">
        <h2 id="adm-records-title">{t('adminWriting.records')}</h2>
        {data.records.length === 0 ? (
          <p className="adm-note">{t('adminWriting.noRecords')}</p>
        ) : (
          <ul className="adm-writing__records">
            {data.records.map((r) => (
              <RecordRow key={r.id} record={r} />
            ))}
          </ul>
        )}
      </Card>
      <ScoreForm submission={data} />
    </div>
  )
}
