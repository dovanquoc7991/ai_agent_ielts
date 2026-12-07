import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarDays, CalendarHeart, ChevronLeft, ChevronRight, Clock3, FileCheck2, GraduationCap, Plus, TriangleAlert } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/toastContext'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { safeLink } from '../../router/safeLink'
import { Seo } from '../../seo'
import {
  addCalendarDays,
  calendarDateKey,
  clearLegacyStudySessions,
  parseCalendarDate,
  startOfCalendarWeek,
  toCalendarEvent,
  toStudySession,
  toStudySessionBody,
  weekRange,
  type CalendarEvent,
  type CalendarKind,
  type ServerCalendarEvent,
  type StudySession,
} from './scheduleData'
import { useScheduleItems, useStudySessionMutations, useStudySessions } from './useSchedule'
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
const FILTERS = ['all', 'study', 'exam', 'course', 'event'] as const
const KINDS: readonly CalendarKind[] = ['study', 'exam', 'course', 'event']
const KIND_ICON = { study: CalendarDays, exam: FileCheck2, course: GraduationCap, event: CalendarHeart } as const
const KIND_TONE = { exam: 'info', course: 'success', event: 'warning' } as const
type ScheduleFilter = (typeof FILTERS)[number]

interface SessionForm {
  title: string
  date: string
  startTime: string
  endTime: string
  notes: string
}

const EMPTY_FORM = (date: string): SessionForm => ({
  title: '',
  date,
  startTime: '09:00',
  endTime: '10:00',
  notes: '',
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

function isStudyEvent(event: CalendarEvent): event is StudySession {
  return event.kind === 'study'
}

export default function MySchedulePage() {
  const { t, formatDate, locale } = useT()
  const toast = useToast()
  const [weekStart, setWeekStart] = useState(() => startOfCalendarWeek(new Date()))
  const [filter, setFilter] = useState<ScheduleFilter>('all')
  const [sessionModalOpen, setSessionModalOpen] = useState(false)
  const [detailEvent, setDetailEvent] = useState<ServerCalendarEvent | null>(null)
  const [deleteEventId, setDeleteEventId] = useState<string | null>(null)
  const [editingEventId, setEditingEventId] = useState<string | null>(null)
  const [form, setForm] = useState<SessionForm>(() => EMPTY_FORM(calendarDateKey(new Date())))
  const [formError, setFormError] = useState('')

  // Sessions used to live in one browser key shared by every account; they are on the server now.
  useEffect(() => clearLegacyStudySessions(), [])

  // Schedule items (exams, courses, events) and the learner's own sessions of the visible Monday-Sunday week.
  const range = useMemo(() => weekRange(weekStart), [weekStart])
  const query = useScheduleItems(range.from, range.to)
  const sessionsQuery = useStudySessions(range.from, range.to)
  const { save, remove } = useStudySessionMutations()
  const serverEvents = useMemo(() => (query.data ?? []).map(toCalendarEvent), [query.data])
  const studySessions = useMemo(() => (sessionsQuery.data ?? []).map(toStudySession), [sessionsQuery.data])
  const allEvents: CalendarEvent[] = [...studySessions, ...serverEvents]
  const days = Array.from({ length: 7 }, (_, index) => addCalendarDays(weekStart, index))
  const weekEnd = days[6]
  const weekStartKey = calendarDateKey(weekStart)
  const weekEndKey = calendarDateKey(weekEnd)
  const inWeek = (event: CalendarEvent) => event.date >= weekStartKey && event.date <= weekEndKey
  const countOf = (kind: CalendarKind) => allEvents.filter((event) => event.kind === kind && inWeek(event)).length
  const weekLabel = `${formatDate(weekStart, { month: 'short', day: 'numeric' })} – ${formatDate(weekEnd, { month: 'short', day: 'numeric', year: 'numeric' })}`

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
    const id = editingEventId
    const body = toStudySessionBody(form)
    // An edit sends empty notes too, so clearing them clears them on the server.
    save.mutate(
      { id, body: id ? { ...body, notes: body.notes ?? '' } : body },
      {
        onSuccess: () => {
          setSessionModalOpen(false)
          setEditingEventId(null)
          toast.success(t(id ? 'schedulePage.toast.updated' : 'schedulePage.toast.added'))
        },
        onError: () => setFormError(t('schedulePage.form.saveFailed')),
      },
    )
  }

  const handleDeleteSession = () => {
    if (!deleteEventId) return
    remove.mutate(deleteEventId, {
      onSuccess: () => {
        setDeleteEventId(null)
        setEditingEventId(null)
        toast.success(t('schedulePage.toast.deleted'))
      },
      onError: () => {
        setDeleteEventId(null)
        toast.error(t('schedulePage.form.deleteFailed'))
      },
    })
  }

  const updateForm = <K extends keyof SessionForm>(key: K, value: SessionForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    setFormError('')
  }

  const visibleEventsForDay = (date: Date) => {
    const key = calendarDateKey(date)
    return allEvents
      .filter((event) => {
        if (event.date !== key || (!isStudyEvent(event) && event.allDay)) return false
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
        {KINDS.map((kind) => {
          const Icon = KIND_ICON[kind]
          return (
            <Card as="article" padding="md" className={`schedule-summary-card schedule-summary-card--${kind}`} key={kind}>
              <span className="schedule-summary-card__icon" aria-hidden="true">
                <Icon size={19} />
              </span>
              <span className="schedule-summary-card__copy">
                <strong>{countOf(kind)}</strong>
                <span>{t(`schedulePage.summary.${kind}`)}</span>
              </span>
            </Card>
          )
        })}
      </section>
      {query.isError && <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />}
      {sessionsQuery.isError && (
        <QueryError error={sessionsQuery.error} onRetry={() => void sessionsQuery.refetch()} retrying={sessionsQuery.isFetching} />
      )}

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
            {(query.isFetching || sessionsQuery.isFetching) && (
              <span className="schedule-calendar__loading" role="status">
                {t('common.loading')}
              </span>
            )}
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
                const dayEvents = serverEvents.filter(
                  (item) => item.allDay && item.date === calendarDateKey(date) && (filter === 'all' || filter === item.kind),
                )
                return (
                  <div className="schedule-all-day__cell" key={calendarDateKey(date)}>
                    {dayEvents.map((event) => (
                      <button
                        type="button"
                        className={`schedule-allday-chip schedule-allday-chip--${event.kind}`}
                        onClick={() => setDetailEvent(event)}
                        title={event.title}
                        key={event.id}
                      >
                        {event.title}
                      </button>
                    ))}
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
                        aria-label={`${event.title}, ${eventTime(event, locale)}`}
                        onClick={() => handleEventClick(event)}
                      >
                        <strong>{event.title}</strong>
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
            {KINDS.map((kind) => (
              <span key={kind}>
                <i className={`schedule-legend__${kind}`} />
                {t(`schedulePage.calendar.filters.${kind}`)}
              </span>
            ))}
          </div>
          <span>{query.isSuccess && sessionsQuery.isSuccess && serverEvents.length === 0 && studySessions.length === 0 ? t('schedulePage.calendar.empty') : t('schedulePage.calendar.editHint')}</span>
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
            <Button type="submit" variant="accent" size="sm" loading={save.isPending}>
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
        loading={remove.isPending}
        onConfirm={handleDeleteSession}
        onCancel={() => setDeleteEventId(null)}
      />

      <Modal
        open={detailEvent !== null}
        onClose={() => setDetailEvent(null)}
        title={detailEvent ? detailEvent.title : ''}
        size="sm"
        className="schedule-detail-modal"
      >
        {detailEvent && (
          <div className="schedule-event-detail">
            <Badge tone={KIND_TONE[detailEvent.kind]}>{t(`schedulePage.eventTypes.${detailEvent.kind}`)}</Badge>
            <p>
              <Clock3 size={15} aria-hidden="true" />
              {detailEvent.allDay
                ? `${formatEventDate(detailEvent.date)} · ${t('schedulePage.calendar.allDay')}`
                : `${formatDate(detailEvent.startsAt, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}${
                    detailEvent.endsAt ? ` – ${formatDate(detailEvent.endsAt, { hour: 'numeric', minute: '2-digit' })}` : ''
                  }`}
            </p>
            {detailEvent.description && <p>{detailEvent.description}</p>}
            {safeLink(detailEvent.link) && (
              <Button to={safeLink(detailEvent.link) ?? undefined} size="sm" onClick={() => setDetailEvent(null)}>
                {t(detailEvent.kind === 'exam' ? 'schedulePage.detail.openExam' : 'schedulePage.detail.open')}
              </Button>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
