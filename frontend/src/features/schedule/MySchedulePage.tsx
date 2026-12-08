import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { CalendarDays, CalendarHeart, ChevronLeft, ChevronRight, Clock3, FileCheck2, GraduationCap, Plus, TriangleAlert } from 'lucide-react'
import { isApiError } from '../../api'
import { Alert } from '../../components/ui/Alert'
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
  toScheduleConflict,
  toStudySession,
  toStudySessionBody,
  weekRange,
  type CalendarEvent,
  type CalendarKind,
  type ServerCalendarEvent,
  type StudySession,
} from './scheduleData'
import { clashEnd, conflictedSessionIds, HOUR_HEIGHT, layoutDay, sessionSlot, START_HOUR, VISIBLE_HOURS } from './scheduleLayout'
import { useMinuteNow, useScheduleItems, useStudySessionMutations, useStudySessions } from './useSchedule'
import './schedule.css'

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

/** Clashes the learner dismissed from the banner, as "sessionId@clashEnd" (epoch ms); a device preference. */
const DISMISSED_CLASHES_KEY = 'schedule.dismissedClashes'
const clashEndOf = (signature: string) => Number(signature.slice(signature.lastIndexOf('@') + 1))

/** The stored dismissed clashes that are not over yet. */
function readDismissedClashes(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(DISMISSED_CLASHES_KEY) ?? '[]')
    const now = Date.now()
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string' && clashEndOf(entry) > now) : []
  } catch {
    return [] // unreadable or blocked storage: nothing dismissed
  }
}

function writeDismissedClashes(signatures: string[]) {
  try {
    if (signatures.length > 0) window.localStorage.setItem(DISMISSED_CLASHES_KEY, JSON.stringify(signatures))
    else window.localStorage.removeItem(DISMISSED_CLASHES_KEY)
  } catch {
    // storage unavailable: dismissed for this page view only
  }
}

export default function MySchedulePage() {
  const { t, formatDate, locale } = useT()
  const toast = useToast()
  const [weekStart, setWeekStart] = useState(() => startOfCalendarWeek(new Date()))
  const [filter, setFilter] = useState<ScheduleFilter>('all')
  const [sessionModalOpen, setSessionModalOpen] = useState(false)
  const [detailEvent, setDetailEvent] = useState<ServerCalendarEvent | null>(null)
  // The events of one time slot, listed in a dialog.
  const [slot, setSlot] = useState<{ date: string; events: CalendarEvent[] } | null>(null)
  const [deleteEventId, setDeleteEventId] = useState<string | null>(null)
  const [editingEventId, setEditingEventId] = useState<string | null>(null)
  const [form, setForm] = useState<SessionForm>(() => EMPTY_FORM(calendarDateKey(new Date())))
  // `onTime` ties the message to the start and end time fields.
  const [formError, setFormError] = useState<{ message: string; onTime: boolean } | null>(null)
  const formErrorId = useId()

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

  // From unfiltered data: the kind filter must not hide a clash.
  const conflicted = conflictedSessionIds(studySessions, serverEvents)
  const isConflicted = (event: CalendarEvent) => isStudyEvent(event) && conflicted.has(event.id)
  // The banner lists only clashes still to come or under way (the blocks stay marked); it re-renders every minute.
  const now = useMinuteNow()
  const [dismissedClashes, setDismissedClashes] = useState(readDismissedClashes)
  // Clashes that ended since the last visit are dropped from the store (read already filtered them out).
  useEffect(() => writeDismissedClashes(readDismissedClashes()), [])
  const activeClashes = studySessions
    .filter((session) => conflicted.has(session.id) && inWeek(session))
    .map((session) => ({ session, end: clashEnd(session, serverEvents) ?? 0 }))
    .filter(({ end }) => end > now)
    .map(({ session, end }) => ({ session, signature: `${session.id}@${end}` }))
    .sort((a, b) => a.session.date.localeCompare(b.session.date) || a.session.startTime.localeCompare(b.session.startTime))
  const weekConflicts = activeClashes.map(({ session }) => session)
  // Shown again only for a clash that was not dismissed (a new one, or a session moved into another clash).
  const showClashBanner = activeClashes.some(({ signature }) => !dismissedClashes.includes(signature))
  const dismissClashes = () => {
    // Clashes that are over are dropped from the store.
    const next = [...new Set([...dismissedClashes.filter((signature) => clashEndOf(signature) > now), ...activeClashes.map((c) => c.signature)])]
    setDismissedClashes(next)
    writeDismissedClashes(next)
  }
  const openSessionSlot = (session: StudySession) =>
    setSlot({ date: session.date, events: sessionSlot(session, studySessions, serverEvents) })
  // "from–to" of everything listed in a slot.
  const slotSpan = (events: CalendarEvent[]) => {
    const from = events.map((event) => event.startTime).sort()[0]
    const to = events.map((event) => event.endTime).sort()[events.length - 1]
    return `${formatTime(from, locale)}–${formatTime(to, locale)}`
  }
  const slotTitle = (date: string, events: CalendarEvent[]) =>
    `${formatDate(parseCalendarDate(date), { weekday: 'long' })} · ${slotSpan(events)}`

  const openNewSession = () => {
    setEditingEventId(null)
    setForm(EMPTY_FORM(calendarDateKey(new Date())))
    setFormError(null)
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
    setFormError(null)
    setSessionModalOpen(true)
  }

  // The server refuses a session overlapping another of the learner's sessions or enrolled classes.
  const saveErrorOf = (error: unknown, date: string) => {
    const conflict = isApiError(error) && error.reason === 'schedule_conflict' ? toScheduleConflict(error.data) : null
    if (!conflict) return { message: t('schedulePage.form.saveFailed'), onTime: false }
    const dayOf = (iso: string) => calendarDateKey(new Date(iso))
    const stamp = (iso: string, withDate: boolean) =>
      formatDate(iso, { ...(withDate && { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit' })
    return {
      message: t('schedulePage.form.conflict', {
        title: conflict.title,
        start: stamp(conflict.starts_at, dayOf(conflict.starts_at) !== date),
        end: stamp(conflict.ends_at, dayOf(conflict.ends_at) !== dayOf(conflict.starts_at)),
      }),
      onTime: true,
    }
  }

  const handleSaveSession = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (form.endTime <= form.startTime) {
      setFormError({ message: t('schedulePage.form.timeError'), onTime: true })
      return
    }
    const id = editingEventId
    const body = toStudySessionBody(form)
    const { date } = form
    // An edit sends empty notes too, so clearing them clears them on the server.
    save.mutate(
      { id, body: id ? { ...body, notes: body.notes ?? '' } : body },
      {
        onSuccess: () => {
          setSessionModalOpen(false)
          setEditingEventId(null)
          toast.success(t(id ? 'schedulePage.toast.updated' : 'schedulePage.toast.added'))
        },
        onError: (error) => setFormError(saveErrorOf(error, date)),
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
    setFormError(null)
  }

  const visibleEventsForDay = (date: Date) => {
    const key = calendarDateKey(date)
    return allEvents.filter((event) => {
      if (event.date !== key || (!isStudyEvent(event) && event.allDay)) return false
      return filter === 'all' || event.kind === filter
    })
  }

  const handleEventClick = (event: CalendarEvent) => {
    if (isStudyEvent(event)) openEditSession(event)
    else setDetailEvent(event)
  }

  // From a slot dialog, which closes first.
  const openFromSlot = (event: CalendarEvent) => {
    setSlot(null)
    handleEventClick(event)
  }

  const timeErrorProps = formError?.onTime ? { 'aria-invalid': true, 'aria-describedby': formErrorId } : {}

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

      {showClashBanner && (
        <Alert
          tone="warning"
          role="status"
          className="schedule-conflicts"
          onDismiss={dismissClashes}
          action={
            <Button type="button" variant="secondary" size="sm" onClick={() => openSessionSlot(weekConflicts[0])}>
              {t('schedulePage.conflicts.view')}
            </Button>
          }
        >
          {t(weekConflicts.length === 1 ? 'schedulePage.conflicts.bannerOne' : 'schedulePage.conflicts.banner', {
            count: weekConflicts.length,
          })}
        </Alert>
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
                  {layoutDay(visibleEventsForDay(date), isConflicted).map((entry) => {
                    const { top, height } = entry
                    if (entry.type === 'more') {
                      const label = t('schedulePage.conflicts.more', { count: entry.events.length - 1 })
                      const key = calendarDateKey(date)
                      return (
                        <button
                          type="button"
                          className="schedule-more"
                          style={{ top, height }}
                          key={`more-${entry.events[0].id}`}
                          aria-label={`${label}, ${slotTitle(key, entry.events)}`}
                          onClick={() => setSlot({ date: key, events: entry.events })}
                        >
                          {label}
                        </button>
                      )
                    }
                    const { event, lane } = entry
                    const warned = isConflicted(event)
                    const name = `${event.title}, ${eventTime(event, locale)}`
                    return (
                      <button
                        type="button"
                        className={`schedule-event schedule-event--${event.kind}${lane === 'full' ? '' : ` schedule-event--${lane}`}${warned ? ' has-warning' : ''}`}
                        style={{ top, height }}
                        key={event.id}
                        aria-label={warned ? `${name}, ${t('schedulePage.conflicts.session')}` : name}
                        onClick={() => (warned && isStudyEvent(event) ? openSessionSlot(event) : handleEventClick(event))}
                      >
                        {warned && <TriangleAlert className="schedule-event__warning" size={11} aria-hidden="true" />}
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
                {...timeErrorProps}
                onChange={(event) => updateForm('startTime', event.target.value)}
              />
            </label>
            <label className="schedule-form__field">
              <span>{t('schedulePage.form.endTime')}</span>
              <input
                type="time"
                required
                value={form.endTime}
                {...timeErrorProps}
                onChange={(event) => updateForm('endTime', event.target.value)}
              />
            </label>
          </div>
          {formError && (
            <p id={formErrorId} className="schedule-form__error" role="alert">
              {formError.message}
            </p>
          )}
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
        open={slot !== null}
        onClose={() => setSlot(null)}
        title={slot ? slotTitle(slot.date, slot.events) : ''}
        size="sm"
      >
        {slot && (
          <div className="schedule-slot">
            <p>{t('schedulePage.conflicts.count', { count: slot.events.length })}</p>
            <ul>
              {slot.events.map((event) => {
                const warned = isConflicted(event)
                const row = (
                  <>
                    <i className={`schedule-slot__dot schedule-legend__${event.kind}`} aria-hidden="true" />
                    <span className="schedule-slot__copy">
                      <strong>{event.title}</strong>
                      <span>{`${eventTime(event, locale)} · ${t(`schedulePage.eventTypes.${event.kind}`)}`}</span>
                      {warned && (
                        <span className="schedule-slot__warning">
                          <TriangleAlert size={13} aria-hidden="true" />
                          {t('schedulePage.conflicts.session')}
                        </span>
                      )}
                    </span>
                  </>
                )
                return (
                  <li key={event.id}>
                    {warned ? (
                      <div className="schedule-slot__row">
                        {row}
                        <Button type="button" variant="secondary" size="sm" onClick={() => openFromSlot(event)}>
                          {t('schedulePage.conflicts.changeTime')}
                        </Button>
                      </div>
                    ) : (
                      <button type="button" className="schedule-slot__row" onClick={() => openFromSlot(event)}>
                        {row}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </Modal>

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
