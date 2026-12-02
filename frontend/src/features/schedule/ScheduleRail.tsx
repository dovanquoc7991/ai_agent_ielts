import { useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import { parseCalendarDate, type FixedScheduleEvent } from './scheduleData'
import './schedule.css'

const NOTIFICATIONS = [
  {
    id: 'course-reminder',
    title: 'schedulePage.notifications.items.courseTitle',
    description: 'schedulePage.notifications.items.courseDescription',
    time: 'schedulePage.notifications.items.courseTime',
  },
  {
    id: 'mock-reminder',
    title: 'schedulePage.notifications.items.mockTitle',
    description: 'schedulePage.notifications.items.mockDescription',
    time: 'schedulePage.notifications.items.mockTime',
  },
] as const

function formatTime(value: string, locale: string) {
  const [hour, minute] = value.split(':').map(Number)
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: minute === 0 ? undefined : '2-digit' }).format(
    new Date(2026, 0, 1, hour, minute),
  )
}

export function ScheduleRail({ events }: { events: FixedScheduleEvent[] }) {
  const { t, formatDate, locale } = useT()
  const [allRead, setAllRead] = useState(false)
  const courses = events.filter((event) => event.kind === 'course')
  const systemEvents = events.filter((event) => event.kind === 'system')

  return (
    <div className="schedule-rail">
      <Card
        as="section"
        padding="md"
        className="schedule-rail-card schedule-rail-card--notifications"
        id="schedule-notifications"
        aria-labelledby="schedule-notifications-title"
      >
        <div className="schedule-rail-card__heading">
          <h2 id="schedule-notifications-title">{t('schedulePage.notifications.title')}</h2>
          <Badge tone={allRead ? 'success' : 'error'} size="sm">
            {allRead ? t('schedulePage.notifications.allCaughtUp') : t('schedulePage.notifications.unreadCount', { count: NOTIFICATIONS.length })}
          </Badge>
        </div>
        <div className="schedule-notification-list">
          {NOTIFICATIONS.map((notification) => (
            <article
              className={`schedule-notification${allRead ? '' : ' is-unread'}`}
              key={notification.id}
            >
              {!allRead && <span className="schedule-notification__dot" aria-hidden="true" />}
              <div>
                <strong>{t(notification.title)}</strong>
                <p>{t(notification.description)}</p>
                <time>{t(notification.time)}</time>
              </div>
            </article>
          ))}
        </div>
        {!allRead && (
          <Button
            variant="link"
            size="sm"
            className="schedule-rail-card__mark-read"
            onClick={() => setAllRead(true)}
          >
            {t('schedulePage.notifications.markAllRead')}
          </Button>
        )}
      </Card>

      <Card
        as="section"
        padding="md"
        className="schedule-rail-card schedule-rail-card--courses"
        aria-labelledby="schedule-courses-title"
      >
        <div className="schedule-rail-card__heading">
          <h2 id="schedule-courses-title">{t('schedulePage.courses.title')}</h2>
          <Badge tone="success" size="sm">{t('schedulePage.sampleData')}</Badge>
        </div>
        <ul className="schedule-rail-course-list">
          {courses.map((event) => (
            <li className="schedule-rail-course" key={event.id}>
              <span className={`schedule-rail-course__mark schedule-rail-course__mark--${event.id.endsWith('writing') ? 'writing' : 'speaking'}`} aria-hidden="true">
                {event.id.endsWith('writing') ? 'W' : 'S'}
              </span>
              <span className="schedule-rail-course__copy">
                <strong>{t(event.titleKey)}</strong>
                <span>
                  {formatDate(parseCalendarDate(event.date), { weekday: 'short', month: 'short', day: 'numeric' })}
                  {' · '}
                  {formatTime(event.startTime, locale)}
                </span>
              </span>
              {event.id.endsWith('writing') && (
                <span className="schedule-rail-course__live">{t('schedulePage.courses.live')}</span>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card
        as="section"
        padding="md"
        className="schedule-rail-card schedule-rail-card--system"
        aria-labelledby="schedule-system-title"
      >
        <div className="schedule-rail-card__heading">
          <h2 id="schedule-system-title">{t('schedulePage.system.title')}</h2>
          <Badge tone="warning" size="sm">{t('schedulePage.system.label')}</Badge>
        </div>
        <ul className="schedule-rail-system-list">
          {systemEvents.map((event) => (
            <li className="schedule-rail-system-event" key={event.id}>
              <time dateTime={event.date}>
                <strong>{parseCalendarDate(event.date).getDate()}</strong>
                <span>{formatDate(parseCalendarDate(event.date), { month: 'short' })}</span>
              </time>
              <span className="schedule-rail-system-event__copy">
                <strong>{t(event.titleKey)}</strong>
                <span>{t(event.descriptionKey)}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
