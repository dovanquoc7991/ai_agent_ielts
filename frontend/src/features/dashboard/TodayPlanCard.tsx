import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Circle } from 'lucide-react'
import type { ReactNode } from 'react'
import { getReviewQueue, queryKeys } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'
import { safeLink } from '../../router/safeLink'
import { SCHEDULE_PATH } from '../notifications/notificationText'
import { useProgressSummary } from '../progress/useProgressSummary'
import { useMinuteNow, useScheduleItems, useStudySessions } from '../schedule/useSchedule'
import { useStudyGoals } from '../goals/useStudyGoals'
import { buildTodayTasks, todayRange, type TodayTask } from './todayPlan'
import './dashboard-home.css'

const DEFAULT_TIME_ZONE = 'Asia/Ho_Chi_Minh'

export function TodayPlanCard() {
  const { t, formatNumber } = useT()
  const now = useMinuteNow()
  const progress = useProgressSummary('week')
  const { goals } = useStudyGoals()
  const timeZone = progress.data?.timezone ?? DEFAULT_TIME_ZONE
  const range = todayRange(new Date(now), timeZone)
  const schedule = useScheduleItems(range.from, range.to)
  const studySessions = useStudySessions(range.from, range.to)
  const vocabulary = useQuery({
    queryKey: [...queryKeys.vocabReview.queue('today-plan'), range.date],
    queryFn: ({ signal }) => getReviewQueue({ limit: 1, offset: 0 }, signal),
    staleTime: 30_000,
    refetchOnMount: 'always',
  })

  const titleId = 'dh-today-title'
  const error =
    (progress.isError && !progress.data) ||
    (schedule.isError && !schedule.data) ||
    (studySessions.isError && !studySessions.data) ||
    (vocabulary.isError && !vocabulary.data)
  const pending =
    !progress.data || !schedule.data || !studySessions.data || !vocabulary.data

  const retry = () => {
    void Promise.all([progress.refetch(), schedule.refetch(), studySessions.refetch(), vocabulary.refetch()])
  }

  let content: ReactNode
  let summary: ReactNode = null
  if (error) {
    content = (
      <ErrorState
        variant="inline"
        title={t('dashboardHome.plan.loadError')}
        message={t('dashboardHome.plan.loadErrorText')}
        retryLabel={t('common.tryAgain')}
        onRetry={retry}
      />
    )
  } else if (pending) {
    content = (
      <div aria-busy="true">
        <Skeleton variant="text" lines={3} />
      </div>
    )
  } else {
    const studySeconds =
      progress.data.study.by_day.find((day) => day.date === range.date)?.seconds ?? 0
    const tasks = buildTodayTasks({
      range,
      now,
      studySeconds,
      studyGoalMinutes: goals.daily,
      vocabulary: vocabulary.data.meta.counts,
      scheduleItems: schedule.data,
      studySessions: studySessions.data,
    })
    const done = tasks.filter((task) => task.done).length
    summary = (
      <p
        className="dh-today__summary"
        aria-live="polite"
        aria-label={t('dashboardHome.plan.summary', { done: formatNumber(done), total: formatNumber(tasks.length) })}
      >
        {t('dashboardHome.plan.summary', { done: formatNumber(done), total: formatNumber(tasks.length) })}
      </p>
    )
    content = (
      <ul className="dh-today__list">
        {tasks.map((task) => (
          <TodayTaskRow key={task.id} task={task} timeZone={timeZone} />
        ))}
      </ul>
    )
  }

  return (
    <Card as="section" padding="lg" className="dh-card dh-today" aria-labelledby={titleId}>
      <div className="dh-today__header">
        <h2 id={titleId} className="dh-today__title">{t('dashboardHome.plan.title')}</h2>
        {summary}
      </div>
      {content}
    </Card>
  )
}

function TodayTaskRow({ task, timeZone }: { task: TodayTask; timeZone: string }) {
  const { t, formatDate, formatNumber } = useT()
  const status = task.done ? t('dashboardHome.plan.doneSr') : t('dashboardHome.plan.todoSr')
  let label: string
  let trailing: ReactNode

  switch (task.kind) {
    case 'study':
      label = t('dashboardHome.plan.studyTitle', { minutes: formatNumber(task.goalMinutes) })
      trailing = (
        <span className="dh-today__value">
          {t('dashboardHome.plan.studyProgress', {
            done: formatNumber(task.minutes),
            goal: formatNumber(task.goalMinutes),
          })}
        </span>
      )
      break
    case 'review':
      label = task.done
        ? t('dashboardHome.plan.reviewDone')
        : t('dashboardHome.plan.reviewTitle', { count: formatNumber(task.due) })
      trailing = task.done ? (
        <span className="dh-today__value">{t('dashboardHome.plan.done')}</span>
      ) : (
        <Button
          size="sm"
          variant="accent"
          to="/dashboard/vocabulary/review"
        >
          {t('dashboardHome.plan.reviewAction')}
        </Button>
      )
      break
    case 'learn':
      label = task.noMoreAvailable
        ? t('dashboardHome.plan.learnUnavailable')
        : t('dashboardHome.plan.learnTitle')
      trailing = task.done ? (
        <span className="dh-today__value">{t('dashboardHome.plan.done')}</span>
      ) : (
        <>
          <span className="dh-today__value">
            {t('dashboardHome.plan.learnProgress', {
              learned: formatNumber(task.learned),
              goal: formatNumber(task.goal),
            })}
          </span>
          <Button size="sm" variant="accent" to="/dashboard/vocabulary/learn">
            {t('dashboardHome.plan.learnAction')}
          </Button>
        </>
      )
      break
    case 'schedule': {
      const start = task.allDay
        ? ''
        : formatDate(task.startsAt, { hour: '2-digit', minute: '2-digit', timeZone })
      label = start ? `${task.title} · ${start}` : task.title
      trailing = task.done ? (
        <span className="dh-today__value">{t('dashboardHome.plan.scheduleEnded')}</span>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          to={safeLink(task.link) ?? SCHEDULE_PATH}
        >
          {t(`dashboardHome.plan.open.${task.scheduleKind}`)}
        </Button>
      )
      break
    }
  }

  return (
    <li className={cx('dh-today__task', task.done && 'is-done')}>
      <span className="dh-today__check" aria-hidden="true">
        {task.done ? <CheckCircle2 size={22} /> : <Circle size={22} />}
      </span>
      <span className="dh-today__label">{label}</span>
      <span className="visually-hidden">{status}</span>
      <span className="dh-today__trailing">{trailing}</span>
    </li>
  )
}
