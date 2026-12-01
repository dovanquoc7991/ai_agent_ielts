import { CheckCircle2, Circle } from 'lucide-react'
import { cx } from '../../components/ui/cx'
import { Emoji } from '../../components/ui/Emoji'
import { useT } from '../../i18n/i18nContext'
import { DonutChart } from './charts/DonutChart'
import { DashboardCard, SoonButton } from './DashboardCard'
import { CONTINUE_LEARNING, SKILL_EMOJI, TODAY_PLAN, VOCABULARY } from './sampleData'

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

export function VocabularyBlock() {
  const { t, formatNumber } = useT()
  const { due, learning, mastered } = VOCABULARY
  const rows = [
    { key: 'due', label: t('dashboardHome.vocabulary.due'), value: due, token: 'warning' },
    { key: 'learning', label: t('dashboardHome.vocabulary.learning'), value: learning, token: 'info' },
    { key: 'mastered', label: t('dashboardHome.vocabulary.mastered'), value: mastered, token: 'success' },
  ]
  return (
    <DashboardCard id="vocab" emoji="brain" title={t('dashboardHome.vocabulary.title')} status="sample">
      <div className="dh-split">
        <DonutChart
          size={120}
          segments={rows.map(({ key, value, token }) => ({ key, value, token }))}
          center={
            <>
              <span className="dh-donut__value">{formatNumber(due)}</span>
              <span className="dh-donut__label">{t('dashboardHome.vocabulary.due')}</span>
            </>
          }
          summary={t('dashboardHome.vocabulary.summary', {
            due: formatNumber(due),
            learning: formatNumber(learning),
            mastered: formatNumber(mastered),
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
            <SoonButton variant="primary">{t('dashboardHome.vocabulary.review')}</SoonButton>
          </div>
        </div>
      </div>
    </DashboardCard>
  )
}
