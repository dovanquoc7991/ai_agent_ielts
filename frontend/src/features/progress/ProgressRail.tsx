import { useState } from 'react'
import { Flame, Lightbulb, Target } from 'lucide-react'
import type { Streak, StudyDay } from '../../api'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { useT } from '../../i18n/i18nContext'
import { MiniRing } from '../../layouts/MiniRing'
import { RailDockItem } from '../../layouts/RailDockItem'
import { Button } from '../../components/ui/Button'
import { MODE_KEY } from '../exams/labels'
import { useAttemptHistory } from '../exam-player/hooks'
import { EditGoalsButton } from '../goals/EditGoalsButton'
import { goalPercent, todayGoalPercent } from '../goals/goals'
import { useStudyGoals } from '../goals/useStudyGoals'
import { useProgressSummary } from './useProgressSummary'
import './progress.css'

type GoalPeriod = 'day' | 'week' | 'month'

const GOAL_PERIODS: readonly GoalPeriod[] = ['day', 'week', 'month']
const STREAK_MARKS = 7

const sum = (days: readonly StudyDay[], key: 'seconds' | 'attempts') => days.reduce((total, d) => total + d[key], 0)

/** The study streak: current and best counts and one flame per day of the current streak (at most one row of 7). */
export function StreakCard({ streak }: { streak: Streak }) {
  const { t } = useT()
  const marks = Array.from({ length: STREAK_MARKS }, (_, i) => i < streak.current)
  return (
    <Card as="section" className="pr-card pr-rail-card pr-streak" aria-labelledby="pr-streak-title">
      <div className="pr-streak__head">
        <span className="pr-streak__flame" aria-hidden="true"><Flame size={25} fill="currentColor" /></span>
        <div>
          <h2 id="pr-streak-title">{t('progressPage.rail.streakTitle')}</h2>
          <p>{t('progressPage.rail.streakSubtitle')}</p>
        </div>
      </div>
      <div className="pr-streak__count">
        <strong>{t('progressPage.rail.streakCount', { count: streak.current })}</strong>
        <span>{t('progressPage.rail.bestStreak', { count: streak.longest })}</span>
      </div>
      <div className="pr-streak__days" aria-label={t('progressPage.rail.streakDays', { count: streak.current })}>
        {marks.map((complete, index) => (
          <span className={complete ? 'is-complete' : ''} key={index} aria-hidden="true">
            {complete ? <Flame size={13} fill="currentColor" /> : <span />}
          </span>
        ))}
      </div>
    </Card>
  )
}

/**
 * Right rail of the Progress page: study streak, study goal and "For you next". The numbers come from the progress
 * summary and are zero for a learner who has not studied yet. There is no recommendation source yet, so "For you next"
 * offers the attempt in progress and is hidden when there is none. In the collapsed rail each card is a dock entry (the
 * streak count; a small ring of today's goal) that shows the card in a popover.
 */
export function ProgressRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t, formatDate } = useT()
  const [period, setPeriod] = useState<GoalPeriod>('day')
  // The learner's goals (or the defaults), the same ones every goal card uses.
  const { goals } = useStudyGoals()
  const week = useProgressSummary('week')
  const month = useProgressSummary('month')
  const unfinished = useAttemptHistory({ status: 'IN_PROGRESS', counted: 1, per_page: 1 })
  // Wait for both queries so a learner with a streak does not see a flash of zeros; a failed query shows zeros.
  if (week.isPending || month.isPending || unfinished.isPending) return null

  const weekDays = week.data?.study.by_day ?? []
  const monthDays = month.data?.study.by_day ?? []
  const streak = week.data?.study.streak ?? { current: 0, longest: 0, freezes_available: 0 }
  const attempt = unfinished.data?.data[0]
  const periodDays = { day: weekDays.slice(-1), week: weekDays, month: monthDays }[period]
  const completed = Math.round(sum(periodDays, 'seconds') / 60)
  const tests = sum(periodDays, 'attempts')
  const goal = { day: goals.daily, week: goals.weekly, month: goals.monthly }[period]
  const percent = goalPercent(completed, goal)
  const radius = 43
  const circumference = 2 * Math.PI * radius

  const streakCard = <StreakCard streak={streak} />
  const goalCard = (
    <Card as="section" className="pr-card pr-rail-card pr-goal" aria-labelledby="pr-goal-title">
      <div className="pr-rail-card__head">
        <span className="pr-rail-card__icon pr-rail-card__icon--goal" aria-hidden="true"><Target size={18} /></span>
        <h2 id="pr-goal-title">{t('progressPage.rail.goalTitle')}</h2>
        <EditGoalsButton />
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
            {completed} / {goal} {t('progressPage.rail.minutes')}
          </small>
        </div>
      </div>
      <p className="pr-goal__tests">
        {t(tests === 1 ? 'progressPage.rail.testCompleted' : 'progressPage.rail.testsCompleted', { count: tests })}
      </p>
    </Card>
  )
  const recommendationCard = attempt && (
    <Card as="section" className="pr-card pr-rail-card pr-recommendation" aria-labelledby="pr-recommendation-title">
      <div className="pr-rail-card__head">
        <span className="pr-rail-card__icon pr-rail-card__icon--recommendation"><Emoji name="light-bulb" size={24} /></span>
        <h2 id="pr-recommendation-title">{t('progressPage.rail.recommendationTitle')}</h2>
      </div>
      <div className="pr-recommendation__content">
        <strong>{attempt.exam.title}</strong>
        <p>
          {t(MODE_KEY[attempt.mode])} · {t('library.continue.startedAt', { date: formatDate(attempt.started_at, { dateStyle: 'medium' }) })}
        </p>
        <Button to={`/exam/attempts/${encodeURIComponent(attempt.id)}`} variant="secondary" size="sm">
          {t('library.continue.action')}
        </Button>
      </div>
    </Card>
  )

  if (collapsed) {
    return (
      <>
        <RailDockItem label={t('progressPage.rail.streakTitle')} icon={<Flame size={20} fill="currentColor" className="pr-dock-flame" />} count={streak.current}>
          {streakCard}
        </RailDockItem>
        <RailDockItem
          label={t('progressPage.rail.goalTitle')}
          visual={
            <MiniRing
              percent={todayGoalPercent(weekDays, goals.daily)}
              label={t('progressPage.rail.goalProgress', { period: t('progressPage.rail.periods.day') })}
            />
          }
        >
          {goalCard}
        </RailDockItem>
        {recommendationCard && (
          <RailDockItem label={t('progressPage.rail.recommendationTitle')} icon={<Lightbulb size={20} />}>
            {recommendationCard}
          </RailDockItem>
        )}
      </>
    )
  }
  return (
    <div className="pr-rail">
      {streakCard}
      {goalCard}
      {recommendationCard}
    </div>
  )
}
