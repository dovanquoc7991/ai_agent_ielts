import { CheckCircle2, XCircle } from 'lucide-react'
import { useParams } from 'react-router'
import { isApiError, type LocalizedText, type StudentGroup, type StudentQuestion } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Breadcrumb } from '../../components/ui/Breadcrumb'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import type { Locale } from '../../i18n/types'
import { Seo } from '../../seo'
import { MODE_KEY } from '../exams/labels'
import { list, rec, str } from '../exams/json'
import { LoadError } from '../exams/shared'
import { useAttemptResult } from './hooks'
import { ATTEMPT_STATUS_KEY } from './labels'
import { formatClock } from './logic/timer'
import './exam-student.css'
import '../../pages/pages.css'
import '../account/account.css'

/** "B" becomes "B. the library" when the group or question has that option; any other text stays as typed. */
function describeAnswer(group: StudentGroup, q: StudentQuestion, value: string): string {
  const pools = [rec(q.payload).options, rec(group.payload).options, rec(group.payload).word_bank]
  for (const pool of pools) {
    const hit = list(pool).find((o) => str(rec(o).label).toLowerCase() === value.toLowerCase())
    if (hit) return `${str(rec(hit).label)}. ${str(rec(hit).text)}`
  }
  return value
}

function explanationText(e: string | LocalizedText | null | undefined, locale: Locale): string {
  if (!e) return ''
  if (typeof e === 'string') return e
  return (locale === 'vi' ? e.vi || e.en : e.en || e.vi) ?? ''
}

function ReviewQuestion({ group, q }: { group: StudentGroup; q: StudentQuestion }) {
  const { t, locale } = useT()
  const r = q.result
  if (!r) return null
  const p = rec(q.payload)
  const prompt = str(p.prompt) || str(p.statement) || str(rec(group.payload).prompt)
  const explanation = explanationText(r.explanation, locale)
  return (
    <li className="xs-review__q">
      <p className="xs-review__head">
        <span className="xp-qnum">{q.number ?? q.position}</span>
        <span className={r.is_correct ? 'xs-ok' : 'xs-bad'}>
          {r.is_correct ? <CheckCircle2 size={16} aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
          {r.is_correct ? t('exam.result.correct') : t('exam.result.incorrect')}
        </span>
      </p>
      {prompt && (
        <p lang="en" className="xs-review__prompt">
          {prompt}
        </p>
      )}
      <p>
        {t('exam.result.yourAnswer')}:{' '}
        <strong lang="en">{r.answer ? describeAnswer(group, q, r.answer) : t('exam.result.noAnswer')}</strong>
      </p>
      {r.correct_answers && r.correct_answers.length > 0 && (
        <p>
          {t('exam.result.correctAnswer')}:{' '}
          <strong lang="en">{r.correct_answers.map((a) => describeAnswer(group, q, a)).join(' / ')}</strong>
        </p>
      )}
      {explanation && (
        <p className="xs-review__explanation">
          <strong>{t('exam.result.explanation')}:</strong> {explanation}
        </p>
      )}
    </li>
  )
}

/** Raw score and, when the attempt's feedback allows, per-question correctness and explanations. Never a band. */
export default function AttemptResultPage() {
  const { t, formatDate, formatNumber } = useT()
  const { attemptId = '' } = useParams()
  const query = useAttemptResult(attemptId)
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
  if (isApiError(query.error) && query.error.reason === 'attempt_not_finished') {
    return (
      <div className="stack">
        <Alert tone="info" title={t('exam.result.notFinishedTitle')} action={<Button to={`/exam/attempts/${attemptId}`}>{t('exam.catalog.continue')}</Button>}>
          {t('exam.result.notFinishedText')}
        </Alert>
      </div>
    )
  }
  if (query.isError || !data) return <LoadError error={query.error} onRetry={() => void query.refetch()} />

  const { attempt, score, review } = data
  const ended = attempt.submitted_at ?? attempt.expired_at

  return (
    <div className="stack">
      <Seo title={t('exam.result.seoTitle')} noindex canonicalPath={false} />
      <Breadcrumb
        items={[
          { label: t('exam.history.title'), to: '/dashboard/attempts' },
          { label: attempt.exam.title },
        ]}
      />
      <div className="acct-head">
        <h1>{t('exam.result.title')}</h1>
        <p>{attempt.exam.title}</p>
        <div className="xs-card__badges">
          <Badge tone="info">{t(MODE_KEY[attempt.mode])}</Badge>
          <Badge tone={attempt.status === 'SUBMITTED' ? 'success' : 'neutral'}>{t(ATTEMPT_STATUS_KEY[attempt.status])}</Badge>
        </div>
      </div>

      <Card as="section" aria-labelledby="xs-score-title" padding="lg" className="xs-score">
        <h2 id="xs-score-title" className="xs-h">
          {t('exam.result.score')}
        </h2>
        {score ? (
          <>
            <p className="xs-score__value">
              <span>{formatNumber(score.raw_score)}</span> / {score.raw_max}
            </p>
            <p className="xs-note">{t('exam.result.percent', { n: formatNumber(score.percentage, { maximumFractionDigits: 1 }) })}</p>
          </>
        ) : (
          <p>{t('exam.result.noScore')}</p>
        )}
        <p className="xs-note">{t('exam.result.estimate')}</p>
        <dl className="xs-facts">
          {ended && (
            <div>
              <dt>{t('exam.result.finished')}</dt>
              <dd>{formatDate(ended, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
            </div>
          )}
          {attempt.time_taken_seconds !== null && (
            <div>
              <dt>{t('exam.result.timeTaken')}</dt>
              <dd>{formatClock(attempt.time_taken_seconds)}</dd>
            </div>
          )}
        </dl>
      </Card>

      {review === null ? (
        <Alert tone="info" role="none">
          {t('exam.result.noReview')}
        </Alert>
      ) : (
        <section className="xs-review" aria-labelledby="xs-review-title">
          <h2 id="xs-review-title" className="xs-h">
            {t('exam.result.reviewTitle')}
          </h2>
          {review.sections.flatMap((s) =>
            s.parts.map((part) => (
              <Card key={`${s.position}-${part.position}`} as="section" padding="lg" aria-label={part.label} className="xs-review__part">
                <h3>{part.label}</h3>
                {part.passage?.transcript && (
                  <details className="xs-transcript">
                    <summary>{t('exam.result.transcript')}</summary>
                    <p lang="en">{part.passage.transcript}</p>
                  </details>
                )}
                {part.items.map((item) => (
                  <ol key={item.group.id} className="xs-review__list">
                    {item.group.questions.map((q) => (
                      <ReviewQuestion key={q.id} group={item.group} q={q} />
                    ))}
                  </ol>
                ))}
              </Card>
            )),
          )}
        </section>
      )}

      <div className="xs-start">
        <Button to="/dashboard/exams" variant="secondary">
          {t('exam.history.browse')}
        </Button>
        <Button to="/dashboard/attempts" variant="ghost">
          {t('exam.catalog.myAttempts')}
        </Button>
      </div>
    </div>
  )
}
