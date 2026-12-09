import { useId } from 'react'
import { Target } from 'lucide-react'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { MiniRing } from '../../layouts/MiniRing'
import { RailDockItem } from '../../layouts/RailDockItem'
import { goalPercent } from './goals'
import { useStudyGoals } from './useStudyGoals'
import { useProgressSummary } from '../progress/useProgressSummary'
import { RailCard } from '../schedule/RailCard'
import './today-goal-rail.css'

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
const DAYS_TO_SHOW = 7
const RING_RADIUS = 59
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function dateOffset(date: string, offset: number): string {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + offset)
  return value.toISOString().slice(0, 10)
}

export function TodayGoalRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t, formatNumber } = useT()
  const { goals } = useStudyGoals()
  const query = useProgressSummary('all')
  const titleId = useId()
  const title = t('dashboardHome.todayGoal.title')
  const data = query.data
  const secondsByDate = new Map(data?.study.by_day.map((day) => [day.date, day.seconds]))
  // `to` is "now" as a local ISO timestamp (e.g. 2026-12-09T16:05:00+07:00); its date part is today's local date.
  const today = data?.to.slice(0, 10)
  const days = today
    ? Array.from({ length: DAYS_TO_SHOW }, (_, index) => {
        const date = dateOffset(today, index - DAYS_TO_SHOW + 1)
        const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
        const dayLabel = t(`dashboardHome.todayGoal.weekdays.${WEEKDAY_KEYS[weekday]}`)
        const minutes = Math.round((secondsByDate.get(date) ?? 0) / 60)
        return { date, dayLabel, minutes, isToday: index === DAYS_TO_SHOW - 1 }
      })
    : []
  const completedMinutes = Math.round((secondsByDate.get(today ?? '') ?? 0) / 60)
  const percent = goalPercent(completedMinutes, goals.daily)
  const chartMaximum = Math.max(goals.daily * 1.5, ...days.map((day) => day.minutes))
  const goalLinePosition = Math.min(100, (goals.daily / chartMaximum) * 100)
  const minutesSummary = t('dashboardHome.todayGoal.minutesSummary', {
    completed: formatNumber(completedMinutes),
    goal: formatNumber(goals.daily),
  })

  const card = (
    <RailCard id={titleId} variant="goal" title={title}>
      {query.isPending && !data ? (
        <div className="today-goal-rail__loading" aria-busy="true">
          <Skeleton variant="rect" height={112} />
          <Skeleton variant="text" width="60%" />
          <Skeleton variant="rect" height={60} />
        </div>
      ) : query.isError && !data ? (
        <ErrorState
          variant="inline"
          title={t('dashboardHome.todayGoal.loadError')}
          message={t('dashboardHome.todayGoal.loadErrorText')}
          retryLabel={t('common.tryAgain')}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : (
        <div className="today-goal-rail__content">
          <div
            className="today-goal-rail__ring"
            role="progressbar"
            aria-label={t('dashboardHome.todayGoal.progressLabel')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={minutesSummary}
          >
            <svg viewBox="0 0 160 160" aria-hidden="true">
              <circle className="today-goal-rail__ring-track" cx="80" cy="80" r={RING_RADIUS} />
              <circle
                className="today-goal-rail__ring-value"
                cx="80"
                cy="80"
                r={RING_RADIUS}
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE * (1 - percent / 100)}
              />
            </svg>
            <strong>{formatNumber(percent)}%</strong>
          </div>
          <p className="today-goal-rail__minutes">{minutesSummary}</p>
          <div className="today-goal-rail__chart">
            <div className="today-goal-rail__plot" aria-hidden="true">
              <span className="today-goal-rail__target-line" style={{ bottom: `${goalLinePosition}%` }} />
              <div className="today-goal-rail__bars">
                {days.map((day) => (
                  <span className="today-goal-rail__bar-column" key={day.date}>
                    <span
                      className={`today-goal-rail__bar${day.isToday ? ' is-today' : ''}`}
                      style={{ height: `${Math.min(100, (day.minutes / chartMaximum) * 100)}%` }}
                    />
                  </span>
                ))}
              </div>
            </div>
            <ul className="today-goal-rail__days" aria-label={t('dashboardHome.todayGoal.chartLabel')}>
              {days.map((day) => (
                <li key={day.date} className={day.isToday ? 'is-today' : ''}>
                  <span className="today-goal-rail__weekday" aria-hidden="true">{day.dayLabel}</span>
                  <span className="visually-hidden">
                    {t('dashboardHome.todayGoal.dayMinutes', {
                      day: day.dayLabel,
                      minutes: formatNumber(day.minutes),
                    })}
                  </span>
                </li>
              ))}
            </ul>
            <span className="visually-hidden">
              {t('dashboardHome.todayGoal.goalLine', { minutes: formatNumber(goals.daily) })}
            </span>
          </div>
        </div>
      )}
    </RailCard>
  )

  if (!collapsed) return card
  return (
    <RailDockItem
      label={title}
      visual={
        data ? (
          <MiniRing percent={percent} label={t('dashboardHome.todayGoal.progressLabel')} />
        ) : (
          <Target size={20} aria-hidden="true" />
        )
      }
    >
      {card}
    </RailDockItem>
  )
}
