import { useId } from 'react'
import { Info } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import { formatDuration } from './libraryUtils'
import {
  MAX_NEW_LIBRARY_ITEMS,
  SAMPLE_LIBRARY_RESOURCES,
  type LibraryResource,
} from './libraryData'
import './library.css'

const ACTIVITY_SAMPLE = [
  { periodKey: 'library.activity.today', completedTests: 2, studyMinutes: 85, goalMinutes: 120 },
  { periodKey: 'library.activity.week', completedTests: 6, studyMinutes: 250, goalMinutes: 600 },
  { periodKey: 'library.activity.month', completedTests: 18, studyMinutes: 765, goalMinutes: 2400 },
] as const

function ResourceSummary({ resource }: { resource: LibraryResource }) {
  const { t } = useT()
  if (resource.kind === 'test') {
    return (
      <>
        {t(resource.tagKey)} · {formatDuration(resource.durationMinutes, t)}
      </>
    )
  }
  return (
    <>
      {t('library.lessonCount', { count: resource.lessonCount })} ·{' '}
      {formatDuration(resource.durationMinutes, t)}
    </>
  )
}

function ContinueCard() {
  const { t } = useT()
  const hintId = useId()
  const resource = SAMPLE_LIBRARY_RESOURCES.find((item) => item.progressPercent !== undefined)
  if (!resource) return null

  const context = resource.resumeContext
  const completedLabel = t('library.progressPercent', { percent: resource.progressPercent ?? 0 })

  return (
    <Card as="section" padding="md" className="lib-rail-card lib-rail-card--continue">
      <h2 className="lib-rail-card__title">{t('library.continue.title')}</h2>
      <p className="lib-rail-card__resource">{resource.title}</p>
      <div className="lib-rail-card__meta">
        {context && <span>{context}</span>}
        <span>{completedLabel}</span>
      </div>
      <div
        className="lib-rail-card__progress"
        role="progressbar"
        aria-label={t('library.progressLabel', { percent: resource.progressPercent ?? 0 })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={resource.progressPercent ?? 0}
      >
        <span style={{ width: `${resource.progressPercent ?? 0}%` }} />
      </div>
      <Button
        variant="accent"
        size="sm"
        fullWidth
        className="lib-rail-card__action"
        aria-disabled="true"
        aria-describedby={hintId}
        title={t('library.comingSoon')}
      >
        {t('library.continue.action')}
      </Button>
      <span id={hintId} hidden>
        {t('library.comingSoon')}
      </span>
    </Card>
  )
}

function NewResourcesCard() {
  const { t } = useT()
  const newResources = SAMPLE_LIBRARY_RESOURCES.filter((resource) => resource.isNew)
    .sort((a, b) => b.addedAt - a.addedAt)
    .slice(0, MAX_NEW_LIBRARY_ITEMS)

  if (newResources.length === 0) return null

  return (
    <Card as="section" padding="md" className="lib-rail-card" aria-labelledby="lib-new-title">
      <h2 id="lib-new-title" className="lib-rail-card__title">
        {t('library.newResources.title')}
      </h2>
      <ul className="lib-new-list">
        {newResources.map((resource) => {
          return (
            <li className="lib-new-list__item" key={resource.id}>
              {resource.imageUrl ? (
                <img
                  className="lib-new-list__thumb"
                  src={resource.imageUrl}
                  alt=""
                  loading="lazy"
                />
              ) : (
                <span
                  className={`lib-new-list__thumb lib-new-list__thumb--${resource.coverTone}`}
                  aria-hidden="true"
                >
                  <span className="lib-new-list__thumb-label">
                    {resource.kind === 'test' ? 'IELTS' : 'LEARN'}
                  </span>
                  <span className="lib-new-list__thumb-lines">
                    <i />
                    <i />
                  </span>
                </span>
              )}
              <span className="lib-new-list__copy">
                <span className="lib-new-list__name">{resource.title}</span>
                <span className="lib-new-list__meta">
                  <ResourceSummary resource={resource} />
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function ActivityGoal({
  periodKey,
  completedTests,
  studyMinutes,
  goalMinutes,
}: (typeof ACTIVITY_SAMPLE)[number]) {
  const { t } = useT()
  const percent = Math.min(100, Math.round((studyMinutes / goalMinutes) * 100))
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

function ActivityCard() {
  const { t } = useT()
  return (
    <Card as="section" padding="md" className="lib-rail-card" aria-labelledby="lib-activity-title">
      <div className="lib-rail-card__heading">
        <h2 id="lib-activity-title" className="lib-rail-card__title">
          {t('library.activity.title')}
        </h2>
        <Badge size="sm" className="lib-rail-card__sample">
          {t('library.sampleData')}
        </Badge>
      </div>
      <div className="lib-activity-list">
        {ACTIVITY_SAMPLE.map((activity) => (
          <ActivityGoal
            key={activity.periodKey}
            {...activity}
          />
          ))}
      </div>
      <p className="lib-activity-note">
        <Info size={12} aria-hidden="true" />
        {t('library.activity.sampleNote')}
      </p>
    </Card>
  )
}

export function LibraryRail() {
  return (
    <div className="lib-rail">
      <ContinueCard />
      <NewResourcesCard />
      <ActivityCard />
    </div>
  )
}
