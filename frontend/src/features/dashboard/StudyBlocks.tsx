import { CheckCircle2, Circle } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { Emoji } from '../../components/ui/Emoji'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { useOverview } from '../account/hooks'
import { DonutChart } from './charts/DonutChart'
import { DashboardCard, SoonButton } from './DashboardCard'
import { CONTINUE_LEARNING, SKILL_EMOJI, TODAY_PLAN } from './sampleData'

/** Decorative bar; the visible percentage text carries the value. */
export function ProgressBar({ percent }: { percent: number }) {
  return (
    <span className="dh-bar" aria-hidden="true">
      <span className="dh-bar__fill" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
    </span>
  )
}

export function ContinueLearningBlock() {
  const { t, formatNumber } = useT()
  return (
    <DashboardCard id="continue" emoji="books" title={t('dashboardHome.continueLearning.title')} status="sample">
      <ul className="dh-list">
        {CONTINUE_LEARNING.map((item) => {
          const name = t(item.nameKey)
          return (
            <li key={item.id} className="dh-activity">
              <Emoji name={SKILL_EMOJI[item.skill]} size={20} />
              <div className="dh-activity__main">
                <p className="dh-activity__name">{name}</p>
                <ProgressBar percent={item.percent} />
                <p className="dh-activity__meta">
                  {t('dashboardHome.continueLearning.progress', { percent: formatNumber(item.percent) })}
                </p>
              </div>
              <SoonButton label={t('dashboardHome.continueLearning.actionLabel', { name })}>
                {t('dashboardHome.continueLearning.action')}
              </SoonButton>
            </li>
          )
        })}
      </ul>
    </DashboardCard>
  )
}

export function TodayPlanBlock() {
  const { t, formatNumber } = useT()
  const total = TODAY_PLAN.length
  const done = TODAY_PLAN.filter((task) => task.done).length
  return (
    <DashboardCard id="plan" emoji="check-mark-button" title={t('dashboardHome.plan.title')} status="sample">
      <div className="dh-split">
        <DonutChart
          size={120}
          segments={[
            { key: 'done', value: done, token: 'success' },
            { key: 'todo', value: total - done, token: 'neutral-soft' },
          ]}
          center={
            <span className="dh-donut__value">
              {formatNumber(done)}
              <span className="dh-donut__of">/{formatNumber(total)}</span>
            </span>
          }
          summary={t('dashboardHome.plan.summary', { done: formatNumber(done), total: formatNumber(total) })}
        />
        <ul className="dh-list dh-split__info dh-checklist">
          {TODAY_PLAN.map((task) => (
            <li key={task.id} className={cx('dh-check', task.done && 'is-done')}>
              {task.done ? (
                <CheckCircle2 size={20} aria-hidden="true" className="dh-check__icon" />
              ) : (
                <Circle size={20} aria-hidden="true" className="dh-check__icon" />
              )}
              <span className="dh-check__label">{t(task.labelKey)}</span>
              <span className="visually-hidden">
                {task.done ? t('dashboardHome.plan.doneSr') : t('dashboardHome.plan.todoSr')}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </DashboardCard>
  )
}

/** Vocabulary on real data: word counts by state from GET /account/overview (data.vocabulary), with a Review now action. */
export function VocabularyBlock() {
  const { t, formatNumber } = useT()
  const query = useOverview()
  const v = query.data?.vocabulary

  let body
  if (query.isError) {
    body = (
      <ErrorState
        variant="inline"
        title={t('dashboardHome.vocabulary.loadError')}
        message={t('dashboardHome.package.loadErrorText')}
        retryLabel={t('common.tryAgain')}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    )
  } else if (query.isPending) {
    body = (
      <div aria-busy="true">
        <Skeleton variant="text" lines={3} />
      </div>
    )
  } else if (!v || v.total === 0) {
    body = (
      <EmptyState
        size="sm"
        align="start"
        icon={<Emoji name="brain" size={28} />}
        title={t('dashboardHome.vocabulary.emptyTitle')}
        description={t('dashboardHome.vocabulary.emptyText')}
        headingLevel={3}
        action={<Button to="/dashboard/vocabulary">{t('dashboardHome.vocabulary.browse')}</Button>}
      />
    )
  } else {
    const rows = [
      { key: 'new', label: t('dashboardHome.vocabulary.new'), value: v.new, token: 'neutral-soft' },
      { key: 'learning', label: t('dashboardHome.vocabulary.learning'), value: v.learning, token: 'info' },
      { key: 'reviewing', label: t('dashboardHome.vocabulary.reviewing'), value: v.reviewing, token: 'warning' },
      { key: 'mastered', label: t('dashboardHome.vocabulary.mastered'), value: v.mastered, token: 'success' },
    ]
    body = (
      <div className="dh-split">
        <DonutChart
          size={120}
          segments={rows.map(({ key, value, token }) => ({ key, value, token }))}
          center={
            <>
              <span className="dh-donut__value">{formatNumber(v.due_today)}</span>
              <span className="dh-donut__label">{t('dashboardHome.vocabulary.due')}</span>
            </>
          }
          summary={t('dashboardHome.vocabulary.summary', {
            due: formatNumber(v.due_today),
            new: formatNumber(v.new),
            learning: formatNumber(v.learning),
            reviewing: formatNumber(v.reviewing),
            mastered: formatNumber(v.mastered),
          })}
        />
        <div className="dh-split__info">
          <ul className="dh-list dh-keylist">
            {rows.map((r) => (
              <li key={r.key} className="dh-key">
                <span className="dh-key__dot" aria-hidden="true" style={{ background: `var(--${r.token})` }} />
                <span className="dh-key__label">{r.label}</span>
                <span className="dh-key__value">{formatNumber(r.value)}</span>
              </li>
            ))}
          </ul>
          <div className="dh-actions">
            {v.due_today > 0 ? (
              <Button to="/dashboard/vocabulary/review">
                {t('dashboardHome.vocabulary.review')} ({formatNumber(v.due_today)})
              </Button>
            ) : (
              <Button variant="secondary" to="/dashboard/vocabulary/learn">
                {t('dashboardHome.vocabulary.learn')}
              </Button>
            )}
            <Button variant="secondary" to="/dashboard/vocabulary/progress">
              {t('dashboardHome.vocabulary.progress')}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <DashboardCard id="vocab" emoji="brain" title={t('dashboardHome.vocabulary.title')}>
      {body}
    </DashboardCard>
  )
}
