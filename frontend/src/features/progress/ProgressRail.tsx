import { useState } from 'react'
import { Flame, Target } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { useT } from '../../i18n/i18nContext'
import { SoonButton } from '../dashboard/DashboardCard'
import './progress.css'

type GoalPeriod = 'day' | 'week' | 'month'

const GOALS: Record<GoalPeriod, { completed: number; goal: number; tests: number }> = {
  day: { completed: 45, goal: 60, tests: 1 },
  week: { completed: 380, goal: 480, tests: 4 },
  month: { completed: 1370, goal: 1800, tests: 13 },
}

const GOAL_PERIODS: readonly GoalPeriod[] = ['day', 'week', 'month']

export function ProgressRail() {
  const { t } = useT()
  const [period, setPeriod] = useState<GoalPeriod>('day')
  const goal = GOALS[period]
  const percent = Math.min(100, Math.round((goal.completed / goal.goal) * 100))
  const radius = 43
  const circumference = 2 * Math.PI * radius

  return (
    <div className="pr-rail">
      <Card as="section" className="pr-card pr-rail-card pr-streak" aria-labelledby="pr-streak-title">
        <div className="pr-streak__head">
          <span className="pr-streak__flame" aria-hidden="true"><Flame size={25} fill="currentColor" /></span>
          <div>
            <h2 id="pr-streak-title">{t('progressPage.rail.streakTitle')}</h2>
            <p>{t('progressPage.rail.streakSubtitle')}</p>
          </div>
        </div>
        <div className="pr-streak__count">
          <strong>{t('progressPage.rail.streakCount', { count: 5 })}</strong>
          <span>{t('progressPage.rail.bestStreak', { count: 12 })}</span>
        </div>
        <div className="pr-streak__days" aria-label={t('progressPage.rail.streakDays', { count: 5 })}>
          {[true, true, true, true, true, false, false].map((complete, index) => (
            <span className={complete ? 'is-complete' : ''} key={index} aria-hidden="true">
              {complete ? <Flame size={13} fill="currentColor" /> : <span />}
            </span>
          ))}
        </div>
      </Card>

      <Card as="section" className="pr-card pr-rail-card pr-goal" aria-labelledby="pr-goal-title">
        <div className="pr-rail-card__head">
          <span className="pr-rail-card__icon pr-rail-card__icon--goal" aria-hidden="true"><Target size={18} /></span>
          <h2 id="pr-goal-title">{t('progressPage.rail.goalTitle')}</h2>
        </div>
        <div className="pr-goal__tabs" role="group" aria-label={t('progressPage.rail.goalPeriod')}>
          {GOAL_PERIODS.map((item) => (
            <button
              type="button"
              aria-pressed={period === item}
              key={item}
              onClick={() => setPeriod(item)}
            >
              {t(`progressPage.rail.periods.${item}`)}
            </button>
          ))}
        </div>
        <div
          className="pr-goal__ring"
          role="progressbar"
          aria-label={t('progressPage.rail.goalProgress', { period: t(`progressPage.rail.periods.${period}`) })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle className="pr-goal__track" cx="50" cy="50" r={radius} />
            <circle
              className="pr-goal__value"
              cx="50"
              cy="50"
              r={radius}
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - percent / 100)}
            />
          </svg>
          <div className="pr-goal__center">
            <strong>{percent}%</strong>
            <span>{t('progressPage.rail.goalComplete')}</span>
            <small>
              {goal.completed} / {goal.goal} {t('progressPage.rail.minutes')}
            </small>
          </div>
        </div>
        <p className="pr-goal__tests">
          {t(goal.tests === 1 ? 'progressPage.rail.testCompleted' : 'progressPage.rail.testsCompleted', {
            count: goal.tests,
          })}
        </p>
      </Card>

      <Card as="section" className="pr-card pr-rail-card pr-recommendation" aria-labelledby="pr-recommendation-title">
        <div className="pr-rail-card__head">
          <span className="pr-rail-card__icon pr-rail-card__icon--recommendation"><Emoji name="light-bulb" size={24} /></span>
          <h2 id="pr-recommendation-title">{t('progressPage.rail.recommendationTitle')}</h2>
        </div>
        <div className="pr-recommendation__content">
          <strong>{t('progressPage.rail.recommendationName')}</strong>
          <p>{t('progressPage.rail.recommendationDescription')}</p>
          <SoonButton variant="secondary" size="sm">
            {t('progressPage.rail.recommendationAction')}
          </SoonButton>
        </div>
      </Card>
    </div>
  )
}
