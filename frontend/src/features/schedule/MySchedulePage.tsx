import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  GraduationCap,
  Plus,
  TriangleAlert,
} from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/toastContext'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import {
  addCalendarDays,
  calendarDateKey,
  createSampleSchedule,
  loadStudySessions,
  parseCalendarDate,
  saveStudySessions,
  startOfCalendarWeek,
  type CalendarEvent,
  type FixedScheduleEvent,
  type StudySession,
} from './scheduleData'
import './schedule.css'

const START_HOUR = 8
const VISIBLE_HOURS = 12
const HOUR_HEIGHT = 62
const DAY_KEYS = [
  'schedulePage.days.sun',
  'schedulePage.days.mon',
  'schedulePage.days.tue',
  'schedulePage.days.wed',
  'schedulePage.days.thu',
  'schedulePage.days.fri',
  'schedulePage.days.sat',
] as const
const FILTERS = ['all', 'study', 'course', 'system'] as const
type ScheduleFilter = (typeof FILTERS)[number]

interface SessionForm {
  title: string
  date: string
  startTime: string
  endTime: string
  notes: string
  reminder: boolean
}

const EMPTY_FORM = (date: string): SessionForm => ({
  title: '',
  date,
  startTime: '09:00',
  endTime: '10:00',
  notes: '',
  reminder: true,
})

function formatTime(value: string, locale: string) {
  const [hour, minute] = value.split(':').map(Number)
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: minute === 0 ? undefined : '2-digit',
  }).format(new Date(2026, 0, 1, hour, minute))
}

function eventTime(event: CalendarEvent, locale: string) {
  return `${formatTime(event.startTime, locale)} – ${formatTime(event.endTime, locale)}`
}

function getEventTitle(event: CalendarEvent, t: ReturnType<typeof useT>['t']) {
  return event.kind === 'study' ? event.title : t(event.titleKey)
}

function isStudyEvent(event: CalendarEvent): event is StudySession {
  return event.kind === 'study'
}

function isFixedEvent(event: CalendarEvent): event is FixedScheduleEvent {
  return event.kind !== 'study'
}

export default function MySchedulePage() {
  const { t, formatDate, locale } = useT()
  const toast = useToast()
  const demo = useMemo(() => createSampleSchedule(), [])
  const [loadedSchedule] = useState(loadStudySessions)
  const [studySessions, setStudySessions] = useState(loadedSchedule.studySessions)
  const [weekStart, setWeekStart] = useState(() => startOfCalendarWeek(new Date()))
  const [filter, setFilter] = useState<ScheduleFilter>('all')
  const [sessionModalOpen, setSessionModalOpen] = useState(false)
  const [detailEvent, setDetailEvent] = useState<FixedScheduleEvent | null>(null)
  const [deleteEventId, setDeleteEventId] = useState<string | null>(null)
  const [editingEventId, setEditingEventId] = useState<string | null>(null)
  const [form, setForm] = useState<SessionForm>(() => EMPTY_FORM(calendarDateKey(new Date())))
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (loadedSchedule.error) {
      toast.error(t(loadedSchedule.error === 'invalid' ? 'schedulePage.storage.invalid' : 'schedulePage.storage.unavailable'))
    }
  }, [loadedSchedule.error, t, toast])

  const fixedEvents = demo.fixedEvents
  const allEvents: CalendarEvent[] = [...studySessions, ...fixedEvents]
  const days = Array.from({ length: 7 }, (_, index) => addCalendarDays(weekStart, index))
  const weekEnd = days[6]
  const weekStartKey = calendarDateKey(weekStart)
  const weekEndKey = calendarDateKey(weekEnd)
  const sessionsThisWeek = studySessions.filter(
    (event) => event.date >= weekStartKey && event.date <= weekEndKey,
  ).length
  const coursesThisWeek = fixedEvents.filter(
    (event) => event.kind === 'course' && event.date >= weekStartKey && event.date <= weekEndKey,
  ).length
  const systemEventsThisWeek = fixedEvents.filter(
    (event) => event.kind === 'system' && event.date >= weekStartKey && event.date <= weekEndKey,
  ).length
  const weekLabel = `${formatDate(weekStart, { month: 'short', day: 'numeric' })} – ${formatDate(weekEnd, { month: 'short', day: 'numeric', year: 'numeric' })}`

  const persistSessions = (next: StudySession[]) => {
    if (!saveStudySessions(next)) {
      toast.error(t('schedulePage.storage.saveFailed'))
      return false
    }
    setStudySessions(next)
    return true
  }

  const openNewSession = () => {
    setEditingEventId(null)
    setForm(EMPTY_FORM(calendarDateKey(new Date())))
    setFormError('')
    setSessionModalOpen(true)
  }

  const openEditSession = (event: StudySession) => {
    setEditingEventId(event.id)
    setForm({
      title: event.title,
      date: event.date,
      startTime: event.startTime,
      endTime: event.endTime,
      notes: event.notes,
      reminder: event.reminder,
    })
    setFormError('')
    setSessionModalOpen(true)
  }

  const handleSaveSession = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (form.endTime <= form.startTime) {
      setFormError(t('schedulePage.form.timeError'))
      return
    }
    const nextSession: StudySession = {
      id: editingEventId ?? `schedule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      kind: 'study',
      title: form.title.trim(),
      date: form.date,
      startTime: form.startTime,
      endTime: form.endTime,
      notes: form.notes.trim(),
      reminder: form.reminder,
    }
    const next = editingEventId
      ? studySessions.map((session) => (session.id === editingEventId ? nextSession : session))
      : [...studySessions, nextSession]
    if (!persistSessions(next)) return

    setSessionModalOpen(false)
    setEditingEventId(null)
    toast.success(t(editingEventId ? 'schedulePage.toast.updated' : 'schedulePage.toast.added'))
  }

  const handleDeleteSession = () => {
    if (!deleteEventId) return
    const next = studySessions.filter((session) => session.id !== deleteEventId)
    if (!persistSessions(next)) return
    setDeleteEventId(null)
    setEditingEventId(null)
    toast.success(t('schedulePage.toast.deleted'))
  }

  const updateForm = <K extends keyof SessionForm>(key: K, value: SessionForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    setFormError('')
  }

  const visibleEventsForDay = (date: Date) => {
    const key = calendarDateKey(date)
    return allEvents
      .filter((event) => {
        if (event.date !== key || (isFixedEvent(event) && event.kind === 'system' && event.allDay)) return false
        return filter === 'all' || event.kind === filter
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
  }

  const handleEventClick = (event: CalendarEvent) => {
    if (isStudyEvent(event)) openEditSession(event)
    else setDetailEvent(event)
  }

  const formatEventDate = (date: string) =>
    formatDate(parseCalendarDate(date), { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <div className="schedule-page">
      <Seo title={t('schedulePage.seoTitle')} noindex canonicalPath={false} />
      <h1 className="visually-hidden">{t('schedulePage.title')}</h1>

      <div className="schedule-page__topbar">
        <Button
          type="button"
          variant="accent"
          size="sm"
          leftIcon={<Plus size={15} aria-hidden="true" />}
          onClick={openNewSession}
        >
          {t('schedulePage.addSchedule')}
        </Button>
      </div>

      <section className="schedule-summary" aria-label={t('schedulePage.summary.title')}>
        <Card as="article" padding="md" className="schedule-summary-card schedule-summary-card--study">
          <span className="schedule-summary-card__icon" aria-hidden="true"><CalendarDays size={19} /></span>
          <span className="schedule-summary-card__copy">
            <strong>{sessionsThisWeek}</strong>
            <span>{t('schedulePage.summary.studySessions')}</span>
          </span>
        </Card>
        <Card as="article" padding="md" className="schedule-summary-card schedule-summary-card--course">
          <span className="schedule-summary-card__icon" aria-hidden="true"><GraduationCap size={19} /></span>
          <span className="schedule-summary-card__copy">
            <strong>{coursesThisWeek}</strong>
            <span>{t('schedulePage.summary.courseSessions')}</span>
          </span>
        </Card>
        <Card as="article" padding="md" className="schedule-summary-card schedule-summary-card--system">
          <span className="schedule-summary-card__icon" aria-hidden="true"><TriangleAlert size={18} /></span>
          <span className="schedule-summary-card__copy">
            <strong>{systemEventsThisWeek}</strong>
            <span>{t('schedulePage.summary.systemEvents')}</span>
          </span>
        </Card>
      </section>

      <Card
        as="section"
        padding="none"
        className="schedule-calendar"
        aria-label={t('schedulePage.calendar.title')}
      >
        <div className="schedule-calendar__toolbar">
          <div className="schedule-calendar__week-nav">
            <div className="schedule-calendar__arrows">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                iconOnly
                aria-label={t('schedulePage.calendar.previousWeek')}
                onClick={() => setWeekStart((current) => addCalendarDays(current, -7))}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                iconOnly
                aria-label={t('schedulePage.calendar.nextWeek')}
                onClick={() => setWeekStart((current) => addCalendarDays(current, 7))}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </div>
            <h2>{weekLabel}</h2>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setWeekStart(startOfCalendarWeek(new Date()))}
            >
              {t('schedulePage.calendar.today')}
            </Button>
            <Badge tone="neutral" size="sm">{t('schedulePage.sampleData')}</Badge>
          </div>
          <div className="schedule-calendar__tools">
            <span className="schedule-calendar__view">
              <CalendarDays size={14} aria-hidden="true" />
              {t('schedulePage.calendar.weekView')}
            </span>
            <label className="schedule-calendar__filter">
              <span className="visually-hidden">{t('schedulePage.calendar.filter')}</span>
              <select value={filter} onChange={(event) => setFilter(event.target.value as ScheduleFilter)}>
                {FILTERS.map((value) => (
                  <option value={value} key={value}>{t(`schedulePage.calendar.filters.${value}`)}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="schedule-calendar__scroll">
          <div className="schedule-calendar__inner">
            <div className="schedule-week-head">
              <div className="schedule-week-head__corner" />
              {days.map((date) => {
                const isToday = calendarDateKey(date) === calendarDateKey(new Date())
                return (
                  <div className={`schedule-day-head${isToday ? ' is-today' : ''}`} key={calendarDateKey(date)}>
                    <span>{t(DAY_KEYS[date.getDay()])}</span>
                    <strong>{date.getDate()}</strong>
                  </div>
                )
              })}
            </div>

            <div className="schedule-all-day">
              <span className="schedule-all-day__label">{t('schedulePage.calendar.allDay')}</span>
              {days.map((date) => {
                const event = fixedEvents.find(
                  (item) =>
                    item.kind === 'system' &&
                    item.allDay &&
                    item.date === calendarDateKey(date) &&
                    (filter === 'all' || filter === 'system'),
                )
                return (
                  <div className="schedule-all-day__cell" key={calendarDateKey(date)}>
                    {event && (
                      <button
                        type="button"
                        className="schedule-system-chip"
                        onClick={() => setDetailEvent(event)}
                        title={t(event.titleKey)}
                      >
                        {t(event.titleKey)}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="schedule-calendar__body">
              <div className="schedule-time-column">
                {Array.from({ length: VISIBLE_HOURS }, (_, index) => {
                  const hour = START_HOUR + index
                  const label = formatTime(`${String(hour).padStart(2, '0')}:00`, locale)
                  return (
                    <span
                      className={`schedule-time-label${index === 0 ? ' is-first' : ''}`}
                      style={{ top: index * HOUR_HEIGHT }}
                      key={hour}
                    >
                      {label}
                    </span>
                  )
                })}
              </div>
              {days.map((date) => (
                <div
                  className={`schedule-day-column${calendarDateKey(date) === calendarDateKey(new Date()) ? ' is-today' : ''}`}
                  key={calendarDateKey(date)}
                >
                  {visibleEventsForDay(date).map((event) => {
                    const [hour, minute] = event.startTime.split(':').map(Number)
                    const [endHour, endMinute] = event.endTime.split(':').map(Number)
                    const top = ((hour - START_HOUR) * 60 + minute) * (HOUR_HEIGHT / 60)
                    const height = Math.max(38, ((endHour - hour) * 60 + endMinute - minute) * (HOUR_HEIGHT / 60))
                    return (
                      <button
                        type="button"
                        className={`schedule-event schedule-event--${event.kind}`}
                        style={{ top, height }}
                        key={event.id}
                        aria-label={`${getEventTitle(event, t)}, ${eventTime(event, locale)}`}
                        onClick={() => handleEventClick(event)}
                      >
                        <strong>{getEventTitle(event, t)}</strong>
                        <span>{formatTime(event.startTime, locale)}</span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="schedule-calendar__footer">
          <div className="schedule-legend">
            <span><i className="schedule-legend__study" />{t('schedulePage.calendar.filters.study')}</span>
            <span><i className="schedule-legend__course" />{t('schedulePage.calendar.filters.course')}</span>
            <span><i className="schedule-legend__system" />{t('schedulePage.calendar.filters.system')}</span>
          </div>
          <span>{t('schedulePage.calendar.editHint')}</span>
        </div>
      </Card>

      <Modal
        open={sessionModalOpen}
        onClose={() => setSessionModalOpen(false)}
        title={t(editingEventId ? 'schedulePage.form.editTitle' : 'schedulePage.form.addTitle')}
        size="sm"
        className="schedule-form-modal"
      >
        <form className="schedule-form" onSubmit={handleSaveSession}>
          <label className="schedule-form__field">
            <span>{t('schedulePage.form.sessionName')}</span>
            <input
              autoFocus
              required
              maxLength={70}
              value={form.title}
              onChange={(event) => updateForm('title', event.target.value)}
              placeholder={t('schedulePage.form.sessionPlaceholder')}
            />
          </label>
          <label className="schedule-form__field">
            <span>{t('schedulePage.form.notes')}</span>
            <textarea
              maxLength={500}
              value={form.notes}
              onChange={(event) => updateForm('notes', event.target.value)}
              placeholder={t('schedulePage.form.notesPlaceholder')}
              rows={3}
            />
          </label>
          <label className="schedule-form__field">
            <span>{t('schedulePage.form.date')}</span>
            <input
              type="date"
              required
              value={form.date}
              onChange={(event) => updateForm('date', event.target.value)}
            />
          </label>
          <div className="schedule-form__row">
            <label className="schedule-form__field">
              <span>{t('schedulePage.form.startTime')}</span>
              <input
                type="time"
                required
                value={form.startTime}
                onChange={(event) => updateForm('startTime', event.target.value)}
              />
            </label>
            <label className="schedule-form__field">
              <span>{t('schedulePage.form.endTime')}</span>
              <input
                type="time"
                required
                value={form.endTime}
                onChange={(event) => updateForm('endTime', event.target.value)}
              />
            </label>
          </div>
          <label className="schedule-reminder">
            <input
              type="checkbox"
              checked={form.reminder}
              onChange={(event) => updateForm('reminder', event.target.checked)}
            />
            <Bell size={15} aria-hidden="true" />
            <span>{t('schedulePage.form.reminder')}</span>
          </label>
          {formError && <p className="schedule-form__error" role="alert">{formError}</p>}
          <div className="schedule-form__actions">
            {editingEventId && (
              <Button
                type="button"
                variant="danger"
                size="sm"
                leftIcon={<TriangleAlert size={14} aria-hidden="true" />}
                onClick={() => {
                  setDeleteEventId(editingEventId)
                  setSessionModalOpen(false)
                }}
              >
                {t('schedulePage.form.delete')}
              </Button>
            )}
            <span className="schedule-form__spacer" />
            <Button type="button" variant="secondary" size="sm" onClick={() => setSessionModalOpen(false)}>
              {t('schedulePage.form.cancel')}
            </Button>
            <Button type="submit" variant="accent" size="sm">
              {t('schedulePage.form.save')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteEventId !== null}
        title={t('schedulePage.form.deleteTitle')}
        description={t('schedulePage.form.deleteDescription')}
        confirmLabel={t('schedulePage.form.confirmDelete')}
        cancelLabel={t('schedulePage.form.cancel')}
        destructive
        onConfirm={handleDeleteSession}
        onCancel={() => setDeleteEventId(null)}
      />

      <Modal
        open={detailEvent !== null}
        onClose={() => setDetailEvent(null)}
        title={detailEvent ? t(detailEvent.titleKey) : ''}
        size="sm"
        className="schedule-detail-modal"
      >
        {detailEvent && (
          <div className="schedule-event-detail">
            <Badge tone={detailEvent.kind === 'course' ? 'success' : 'warning'}>
              {t(detailEvent.kind === 'course' ? 'schedulePage.eventTypes.course' : 'schedulePage.eventTypes.system')}
            </Badge>
            <p>
              <Clock3 size={15} aria-hidden="true" />
              {formatEventDate(detailEvent.date)}
              {' · '}
              {eventTime(detailEvent, locale)}
            </p>
            <p>{t(detailEvent.descriptionKey)}</p>
          </div>
        )}
      </Modal>
    </div>
  )
}
