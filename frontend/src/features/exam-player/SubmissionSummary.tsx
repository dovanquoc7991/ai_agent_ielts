import { useEffect, useRef, useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { RadioGroup } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import type { SubmitFailure } from './logic/playerMachine'
import { partTitle, sectionName } from './labels'
import { QuestionNavigatorItem } from './QuestionNavigatorItem'
import type { ExamSession } from './useExamSession'

type Filter = 'all' | 'unanswered' | 'flagged'

interface Props {
  session: ExamSession
  failure: SubmitFailure | null
  onReturn: () => void
  onSubmit: () => void
}

/** Review screen: counts, a status grid grouped by part (status only, no answer content) and the submit action. */
export function SubmissionSummary({ session, failure, onReturn, onSubmit }: Props) {
  const { t } = useT()
  const { counts, statuses, model } = session
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  const shown = statuses.filter((s) => (filter === 'all' ? true : filter === 'unanswered' ? !s.answered : s.flagged))

  return (
    <section className="xp-summary" aria-labelledby="xp-summary-title">
      <h2 id="xp-summary-title" ref={headingRef} tabIndex={-1} className="xp-summary__title">
        {t('exam.summary.title')}
      </h2>
      <dl className="xp-counts">
        <div>
          <dt>{t('exam.summary.total')}</dt>
          <dd>{counts.total}</dd>
        </div>
        <div>
          <dt>{t('exam.summary.answered')}</dt>
          <dd>{counts.answered}</dd>
        </div>
        <div>
          <dt>{t('exam.summary.unanswered')}</dt>
          <dd>{counts.unanswered}</dd>
        </div>
        <div>
          <dt>{t('exam.summary.flagged')}</dt>
          <dd>{counts.flagged}</dd>
        </div>
      </dl>
      {counts.unanswered > 0 ? (
        <Alert tone="warning" role="none">
          {t('exam.summary.warnUnanswered', { n: counts.unanswered })}
        </Alert>
      ) : (
        <Alert tone="info" role="none">
          {t('exam.summary.allAnswered')}
        </Alert>
      )}
      {failure && (
        <Alert tone="error">
          {failure === 'network' ? t('exam.submit.failedNetwork') : failure === 'not_applied' ? t('exam.submit.failedExpired') : t('exam.submit.failed')}
        </Alert>
      )}
      <RadioGroup
        legend={t('exam.summary.filter.label')}
        name="xp-summary-filter"
        variant="pills"
        value={filter}
        onChange={(v) => setFilter(v as Filter)}
        options={[
          { value: 'all', label: t('exam.summary.filter.all') },
          { value: 'unanswered', label: t('exam.summary.filter.unanswered') },
          { value: 'flagged', label: t('exam.summary.filter.flagged') },
        ]}
      />
      {shown.length === 0 ? (
        <p className="xp-hint">{t('exam.summary.filter.none')}</p>
      ) : (
        model.parts.map((part) => {
          const items = shown.filter((s) => s.partIndex === part.partIndex)
          if (items.length === 0) return null
          return (
            <div key={part.key} className="xp-summary__part">
              <h3 className="xp-summary__partlabel">{partTitle(t, part)}</h3>
              <ul className="xp-nav__items">
                {items.map((s) => (
                  <li key={s.id}>
                    <QuestionNavigatorItem status={s} onSelect={session.goTo} section={sectionName(t, part)} />
                  </li>
                ))}
              </ul>
            </div>
          )
        })
      )}
      <div className="xp-summary__actions">
        <Button variant="secondary" onClick={onReturn}>
          {t('exam.summary.returnToQuestions')}
        </Button>
        <Button variant="primary" onClick={onSubmit}>
          {failure ? t('exam.submit.retry') : t('exam.submit.button')}
        </Button>
      </div>
    </section>
  )
}
