import { Link } from 'react-router'
import { BookOpen, Play } from 'lucide-react'
import type { AttemptSummary, StudentExam, StudyDay } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import { MiniRing } from '../../layouts/MiniRing'
import { RailDockItem } from '../../layouts/RailDockItem'
import { MODE_KEY } from '../exams/labels'
import { useAttemptHistory, useStudentExams } from '../exam-player/hooks'
import { EditGoalsButton } from '../goals/EditGoalsButton'
import { goalPercent, todayGoalPercent } from '../goals/goals'
import { useStudyGoals } from '../goals/useStudyGoals'
import { useProgressSummary } from '../progress/useProgressSummary'
import { formatDuration } from './libraryUtils'
import { ResourceThumbnail } from './ResourceThumbnail'
import './library.css'

const MAX_NEW_ITEMS = 3

/** The newest unfinished attempt that already counts for the quota (the rail hides the card without one). */
function ContinueCard({ attempt }: { attempt: AttemptSummary }) {
  const { t, formatDate } = useT()
  const progress = attempt.progress
  const percent = progress && progress.total > 0 ? Math.min(100, Math.round((progress.answered / progress.total) * 100)) : 0
  return (
    <Card as="section" padding="md" className="lib-rail-card lib-rail-card--continue" aria-labelledby="lib-continue-title">
      <h2 id="lib-continue-title" className="lib-rail-card__title">
        {t('library.continue.title')}
      </h2>
      <p className="lib-rail-card__resource">{attempt.exam.title}</p>
      <div className="lib-rail-card__meta">
        <span>{t(MODE_KEY[attempt.mode])}</span>
        <span>{t('library.continue.startedAt', { date: formatDate(attempt.started_at, { dateStyle: 'medium' }) })}</span>
      </div>
      <div
        className="lib-rail-card__progress"
        role="progressbar"
        aria-label={t('library.continue.progressLabel', { percent })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <Button to={`/exam/attempts/${encodeURIComponent(attempt.id)}`} variant="accent" size="sm" className="lib-rail-card__action">
        {t('library.continue.action')}
      </Button>
    </Card>
  )
}

/** Tests first published in the last 7 days. */
function NewResourcesCard({ fresh }: { fresh: StudentExam[] }) {
  const { t } = useT()
  return (
    <Card as="section" padding="md" className="lib-rail-card lib-rail-card--new" aria-labelledby="lib-new-title">
      <h2 id="lib-new-title" className="lib-rail-card__title">
        {t('library.newResources.title')}
      </h2>
      <ul className="lib-new-list">
        {fresh.map((exam) => (
          <li className="lib-new-list__item" key={exam.id}>
            <ResourceThumbnail imageUrl={exam.thumbnail_url} skill={exam.skill} kind={exam.kind} title={exam.title} />
            <span className="lib-new-list__copy">
              <Link className="lib-new-list__name" to={`/dashboard/exams/${encodeURIComponent(exam.slug)}`}>
                {exam.title}
              </Link>
              <span className="lib-new-list__meta">
                {t(MODE_KEY[exam.kind])} · {t('library.questionCount', { count: exam.question_count })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Periods of the activity card; their goals are the learner's study goals (or the defaults). */
const ACTIVITY_PERIODS = [
  { periodKey: 'library.activity.today', goal: 'daily' },
  { periodKey: 'library.activity.week', goal: 'weekly' },
  { periodKey: 'library.activity.month', goal: 'monthly' },
] as const

function ActivityGoal({ periodKey, completedTests, studyMinutes, goalMinutes }: { periodKey: (typeof ACTIVITY_PERIODS)[number]['periodKey']; completedTests: number; studyMinutes: number; goalMinutes: number }) {
  const { t } = useT()
  const percent = goalPercent(studyMinutes, goalMinutes)
  const circumference = 2 * Math.PI * 19

  return (
    <div className="lib-activity-item">
      <svg
        className="lib-activity-ring"
        viewBox="0 0 48 48"
        role="progressbar"
        aria-label={t('library.activity.goalProgress', { period: t(periodKey) })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <circle className="lib-activity-ring__track" cx="24" cy="24" r="19" />
        <circle
          className="lib-activity-ring__progress"
          cx="24"
          cy="24"
          r="19"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - percent / 100)}
        />
        <text x="24" y="24">{percent}%</text>
      </svg>
      <div className="lib-activity-item__copy">
        <strong>{t(periodKey)}</strong>
        <span>{t('library.activity.testCount', { count: completedTests })}</span>
        <span className="lib-activity-item__time">
          {t('library.activity.goalTime', {
            elapsed: formatDuration(studyMinutes, t),
            goal: formatDuration(goalMinutes, t),
          })}
        </span>
      </div>
    </div>
  )
}

/** Study time and tests today, this week and over the last 30 days; all zeros when the learner has not studied yet. */
function ActivityCard({ weekDays, monthDays }: { weekDays: StudyDay[]; monthDays: StudyDay[] }) {
  const { t } = useT()
  const totals = (days: StudyDay[]) => ({
    completedTests: days.reduce((sum, d) => sum + d.attempts, 0),
    studyMinutes: Math.round(days.reduce((sum, d) => sum + d.seconds, 0) / 60),
  })
  const byPeriod = [totals(weekDays.slice(-1)), totals(weekDays), totals(monthDays)]
  const { goals } = useStudyGoals()
  return (
    <Card as="section" padding="md" className="lib-rail-card lib-rail-card--activity" aria-labelledby="lib-activity-title">
      <div className="lib-rail-card__heading">
        <h2 id="lib-activity-title" className="lib-rail-card__title">
          {t('library.activity.title')}
        </h2>
        <EditGoalsButton />
      </div>
      <div className="lib-activity-list">
        {ACTIVITY_PERIODS.map((period, index) => (
          <ActivityGoal key={period.periodKey} periodKey={period.periodKey} goalMinutes={goals[period.goal]} {...byPeriod[index]} />
        ))}
      </div>
    </Card>
  )
}

/**
 * Library widgets: the continue and activity cards are always shown (empty progress bar, zero study time); the new
 * tests card appears only when there is a new test. In the collapsed rail each card is a dock entry (the new tests
 * count; a small ring of today's goal for the activity card) that shows the card in a popover.
 */
export function LibraryRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useT()
  const { goals } = useStudyGoals()
  const attempts = useAttemptHistory({ status: 'IN_PROGRESS', counted: 1, per_page: 1 })
  const newest = useStudentExams({ sort: 'newest', per_page: 10 })
  const progress = useProgressSummary('week')
  const month = useProgressSummary('month')

  const attempt = attempts.data?.data[0]
  const fresh = (newest.data?.data ?? []).filter((exam) => exam.is_new).slice(0, MAX_NEW_ITEMS)
  if (attempts.isPending || newest.isPending || progress.isPending || month.isPending) return null
  const weekDays = progress.data?.study.by_day ?? []
  const activity = <ActivityCard weekDays={weekDays} monthDays={month.data?.study.by_day ?? []} />

  if (collapsed) {
    const today = t('library.activity.today')
    return (
      <>
        {attempt && (
          <RailDockItem label={t('library.continue.title')} icon={<Play size={20} />}>
            <ContinueCard attempt={attempt} />
          </RailDockItem>
        )}
        {fresh.length > 0 && (
          <RailDockItem label={t('library.newResources.title')} icon={<BookOpen size={20} />} count={fresh.length}>
            <NewResourcesCard fresh={fresh} />
          </RailDockItem>
        )}
        <RailDockItem
          label={t('library.activity.title')}
          visual={<MiniRing percent={todayGoalPercent(weekDays, goals.daily)} label={t('library.activity.goalProgress', { period: today })} />}
        >
          {activity}
        </RailDockItem>
      </>
    )
  }
  return (
    <div className="lib-rail">
      {/* Only a counted unfinished attempt; hidden otherwise. */}
      {attempt && <ContinueCard attempt={attempt} />}
      {fresh.length > 0 && <NewResourcesCard fresh={fresh} />}
      {activity}
    </div>
  )
}
