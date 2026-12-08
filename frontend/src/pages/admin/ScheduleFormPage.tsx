import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bell, CalendarClock, Flag, Rocket, Users } from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import {
  createAdminCourse,
  createAdminEvent,
  deleteAdminCourse,
  deleteAdminEvent,
  getAdminCourse,
  getAdminEvent,
  getAdminExamSet,
  isApiError,
  listAdminExamSets,
  setAdminExamSetSchedule,
  updateAdminCourse,
  updateAdminEvent,
  type AdminCourse,
  type AdminCourseStatus,
  type AdminEvent,
  type AdminEventStatus,
  type AdminExamSet,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { Checkbox, Select, TextField, Textarea } from '../../components/ui/fields'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminKeys } from '../../features/admin/keys'
import {
  allDayEndToLocalDate,
  browserTimeZone,
  endNotAfterStart,
  isoToLocalDate,
  isoToLocalInput,
  localDateToIso,
  localInputToIso,
} from '../../features/admin/scheduleTime'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, useUnsavedChangesGuard } from '../../features/admin/ui'
import { MODE_KEY } from '../../features/exams/labels'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import '../pages.css'
import '../../features/admin/admin.css'

type FormType = 'exam' | 'course' | 'event'
const FORM_TYPES: readonly FormType[] = ['exam', 'course', 'event']
const TYPE_KEY: Record<FormType, 'EXAM' | 'COURSE' | 'EVENT'> = { exam: 'EXAM', course: 'COURSE', event: 'EVENT' }
const EVENT_STATUSES: readonly AdminEventStatus[] = ['ACTIVE', 'CANCELLED']
const COURSE_STATUSES: readonly AdminCourseStatus[] = ['DRAFT', 'PUBLISHED', 'ARCHIVED']
const MAX_SESSIONS = 100
const LIST_PATH = '/admin/schedule'

interface SessionRow {
  key: string
  id?: number
  title: string
  start: string
  end: string
}

interface Values {
  title: string
  description: string
  eventStatus: AdminEventStatus
  courseStatus: AdminCourseStatus
  allDay: boolean
  start: string
  end: string
  startDate: string
  endDate: string
  examId: string
  sessions: SessionRow[]
}

let rowCounter = 0
const newRowKey = () => `row-${++rowCounter}`

function initialValues(type: FormType, data: AdminEvent | AdminCourse | AdminExamSet | null): Values {
  const base: Values = {
    title: '',
    description: '',
    eventStatus: 'ACTIVE',
    courseStatus: 'DRAFT',
    allDay: false,
    start: '',
    end: '',
    startDate: '',
    endDate: '',
    examId: '',
    sessions: [],
  }
  if (!data) return base
  if (type === 'event') {
    const e = data as AdminEvent
    return {
      ...base,
      title: e.title,
      description: e.description ?? '',
      eventStatus: e.status,
      allDay: e.all_day,
      start: e.all_day ? '' : isoToLocalInput(e.starts_at),
      end: e.all_day ? '' : isoToLocalInput(e.ends_at),
      startDate: e.all_day ? isoToLocalDate(e.starts_at) : '',
      endDate: e.all_day ? allDayEndToLocalDate(e.ends_at) : '',
    }
  }
  if (type === 'course') {
    const c = data as AdminCourse
    return {
      ...base,
      title: c.title,
      description: c.description ?? '',
      courseStatus: c.status,
      sessions: c.sessions.map((s) => ({ key: newRowKey(), id: s.id, title: s.title, start: isoToLocalInput(s.starts_at), end: isoToLocalInput(s.ends_at) })),
    }
  }
  const x = data as AdminExamSet
  return { ...base, examId: x.id, start: isoToLocalInput(x.scheduled_start_at), end: isoToLocalInput(x.scheduled_end_at) }
}

/** Inline checks mirroring the server rules (title 1-160, description up to 2000, end after start). */
function validate(type: FormType, v: Values): Record<string, MessageKey> {
  const e: Record<string, MessageKey> = {}
  if (type !== 'exam') {
    const title = v.title.trim()
    if (title.length < 1 || title.length > 160) e.title = 'adminSchedule.errors.title'
    if (v.description.length > 2000) e.description = 'adminSchedule.errors.description'
  }
  if (type === 'exam' && v.examId === '') e.examId = 'adminSchedule.errors.exam'
  if (type === 'exam' || (type === 'event' && !v.allDay)) {
    if (v.start === '') e.start = 'adminSchedule.errors.start'
    else if (endNotAfterStart(v.start, v.end)) e.end = 'adminSchedule.errors.end'
  }
  if (type === 'event' && v.allDay) {
    if (v.startDate === '') e.startDate = 'adminSchedule.errors.start'
    else if (v.endDate !== '' && v.endDate < v.startDate) e.endDate = 'adminSchedule.errors.end'
  }
  if (type === 'course') {
    if (v.sessions.length > MAX_SESSIONS) e.sessions = 'adminSchedule.errors.sessionsMax'
    v.sessions.forEach((s, i) => {
      if (s.title.trim() === '') e[`sessions.${i}.title`] = 'adminSchedule.errors.sessionTitle'
      if (s.start === '') e[`sessions.${i}.start`] = 'adminSchedule.errors.start'
      if (s.end === '') e[`sessions.${i}.end`] = 'adminSchedule.errors.sessionEnd'
      else if (endNotAfterStart(s.start, s.end)) e[`sessions.${i}.end`] = 'adminSchedule.errors.end'
    })
  }
  return e
}

/** Server 422 field names to the form's names. */
function mapServerErrors(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, msg] of Object.entries(raw)) {
    const key = k
      .replace(/^scheduled_start_at$/, 'start')
      .replace(/^scheduled_end_at$/, 'end')
      .replace(/^starts_at$/, 'start')
      .replace(/^ends_at$/, 'end')
      .replace(/^(sessions\.\d+)\.starts_at$/, '$1.start')
      .replace(/^(sessions\.\d+)\.ends_at$/, '$1.end')
    out[key] = msg
  }
  return out
}

/** The four automatic notifications every scheduled item gets (informational). */
function NotificationChips() {
  const { t } = useT()
  const chips: { icon: typeof Bell; key: MessageKey }[] = [
    { icon: CalendarClock, key: 'adminSchedule.form.notif30' },
    { icon: Bell, key: 'adminSchedule.form.notif15' },
    { icon: Rocket, key: 'adminSchedule.form.notifStart' },
    { icon: Flag, key: 'adminSchedule.form.notifEnd' },
  ]
  return (
    <div className="adm-sched__notifs">
      <p className="adm-sched__label">{t('adminSchedule.form.notifTitle')}</p>
      <ul className="adm-sched__chips">
        {chips.map(({ icon: Icon, key }) => (
          <li key={key} className="adm-sched__chip">
            <Icon size={14} aria-hidden="true" />
            {t(key)}
          </li>
        ))}
      </ul>
    </div>
  )
}

function ScheduleForm({ type: initialType, data }: { type: FormType; data: AdminEvent | AdminCourse | AdminExamSet | null }) {
  const { t } = useT()
  const navigate = useNavigate()
  const editing = data !== null
  const [type, setType] = useState<FormType>(initialType)
  const initial = useMemo(() => initialValues(initialType, data), [initialType, data])
  const [v, setV] = useState<Values>(initial)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<'delete' | 'remove' | null>(null)
  const dirty = JSON.stringify(v) !== JSON.stringify(initial) || type !== initialType
  const guard = useUnsavedChangesGuard(dirty)
  const zone = browserTimeZone()

  const examSets = useQuery({
    queryKey: adminKeys.list('exam-sets', { status: 'PUBLISHED', per_page: 100 }),
    queryFn: ({ signal }) => listAdminExamSets({ status: 'PUBLISHED', per_page: 100 }, signal),
    enabled: type === 'exam',
  })
  const examOptions = (examSets.data?.data ?? []).map((x) => ({ value: x.id, label: `${x.title} · ${t(MODE_KEY[x.kind])}` }))
  // Editing an exam keeps it selectable even when the list does not return it.
  if (type === 'exam' && data && !examOptions.some((o) => o.value === (data as AdminExamSet).id)) {
    const x = data as AdminExamSet
    examOptions.unshift({ value: x.id, label: `${x.title} · ${t(MODE_KEY[x.kind])}` })
  }

  const set = <K extends keyof Values>(k: K, val: Values[K]) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: val }))
  }
  const setSession = (index: number, patch: Partial<SessionRow>) => {
    setServer({})
    setV((cur) => ({ ...cur, sessions: cur.sessions.map((s, i) => (i === index ? { ...s, ...patch } : s)) }))
  }
  const clientErrors = validate(type, v)
  const errorOf = (name: string): string | undefined => {
    if (server[name]) return server[name]
    const key = clientErrors[name]
    if (!key) return undefined
    // The end-after-start check shows as soon as both are filled; the rest after the first save attempt.
    if (submitted || key === 'adminSchedule.errors.end') return t(key)
    return undefined
  }

  const onSaveError = (err: unknown) => {
    setServer(mapServerErrors(fieldErrors(err)))
    if (isApiError(err) && err.status === 422) setFormError(t('adminSchedule.form.saveFailed'))
  }
  const afterCreate = (path: string) => {
    guard.allowNext()
    navigate(path, { replace: true })
  }

  const saveEvent = useAdminMutation(
    () => {
      const body = {
        title: v.title.trim(),
        description: v.description.trim() || null,
        all_day: v.allDay,
        status: v.eventStatus,
        starts_at: (v.allDay ? localDateToIso(v.startDate) : localInputToIso(v.start)) ?? '',
        ends_at: v.allDay ? localDateToIso(v.endDate || v.startDate, true) : localInputToIso(v.end),
      }
      return editing ? updateAdminEvent((data as AdminEvent).id, body) : createAdminEvent(body)
    },
    { success: t('adminSchedule.form.saved'), notifications: true, onSuccess: (saved) => !editing && afterCreate(`${LIST_PATH}/event/${saved.id}`), onError: onSaveError },
  )
  const saveCourse = useAdminMutation(
    () => {
      const body = {
        title: v.title.trim(),
        description: v.description.trim() || null,
        status: v.courseStatus,
        sessions: v.sessions.map((s) => ({
          ...(s.id !== undefined ? { id: s.id } : {}),
          title: s.title.trim(),
          starts_at: localInputToIso(s.start) ?? '',
          ends_at: localInputToIso(s.end) ?? '',
        })),
      }
      return editing ? updateAdminCourse((data as AdminCourse).id, body) : createAdminCourse(body)
    },
    { success: t('adminSchedule.form.saved'), notifications: true, onSuccess: (saved) => !editing && afterCreate(`${LIST_PATH}/course/${saved.id}`), onError: onSaveError },
  )
  const saveExam = useAdminMutation(
    () => setAdminExamSetSchedule(v.examId, { scheduled_start_at: localInputToIso(v.start), scheduled_end_at: localInputToIso(v.end) }),
    { success: t('adminSchedule.form.saved'), notifications: true, onSuccess: (saved) => !editing && afterCreate(`${LIST_PATH}/exam/${saved.id}`), onError: onSaveError },
  )
  const removeExam = useAdminMutation(() => setAdminExamSetSchedule(v.examId, { scheduled_start_at: null, scheduled_end_at: null }), {
    success: t('adminSchedule.form.removed'),
    notifications: true,
    onSuccess: () => {
      guard.allowNext()
      navigate(LIST_PATH)
    },
    onError: (err) => {
      setConfirm(null)
      onSaveError(err)
    },
  })
  const remove = useAdminMutation(() => (type === 'course' ? deleteAdminCourse((data as AdminCourse).id) : deleteAdminEvent((data as AdminEvent).id)), {
    success: t('adminSchedule.form.deleted'),
    notifications: true,
    onSuccess: () => {
      guard.allowNext()
      navigate(LIST_PATH)
    },
    onError: () => setConfirm(null),
  })
  const saving = saveEvent.isPending || saveCourse.isPending || saveExam.isPending

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    const errors = validate(type, v)
    const first = Object.keys(errors)[0]
    if (first) {
      document.getElementById(`sched-${first.replaceAll('.', '-')}`)?.focus()
      return
    }
    if (type === 'event') saveEvent.mutate()
    else if (type === 'course') saveCourse.mutate()
    else saveExam.mutate()
  }

  const examHasSchedule = type === 'exam' && data !== null && ((data as AdminExamSet).scheduled_start_at || (data as AdminExamSet).scheduled_end_at)
  const timeHint = t('adminSchedule.form.timeZone', { zone })

  return (
    <form onSubmit={submit} noValidate className="stack adm-sched">
      {guard.node}
      <AdminPageHeader
        title={editing ? t('adminSchedule.form.editTitle') : t('adminSchedule.form.newTitle')}
        breadcrumb={[{ label: t('adminSchedule.title'), to: LIST_PATH }, { label: editing ? t('adminSchedule.form.editTitle') : t('adminSchedule.form.newTitle') }]}
      />
      <FormAlert message={formError} />
      <Card padding="lg">
        <div className="adm-sched__top">
          <div className="adm-sched__types" role="group" aria-label={t('adminSchedule.form.typeLabel')}>
            {FORM_TYPES.map((value) => (
              <button
                key={value}
                type="button"
                className="adm-sched__type"
                aria-pressed={type === value}
                disabled={editing && type !== value}
                onClick={() => {
                  setServer({})
                  setType(value)
                }}
              >
                {t(`adminSchedule.types.${TYPE_KEY[value]}`)}
              </button>
            ))}
          </div>
          <span className="adm-sched__audience">
            <Users size={14} aria-hidden="true" />
            {t('adminSchedule.form.audience')}: {type === 'course' ? t('adminSchedule.form.audienceEnrolled') : t('adminSchedule.form.audienceAll')}
          </span>
        </div>

        <fieldset className="adm-fieldset">
          <legend>{t(`adminSchedule.types.${TYPE_KEY[type]}`)}</legend>

          {type === 'exam' && (
            <>
              <Select
                id="sched-examId"
                label={t('adminSchedule.form.exam')}
                required
                placeholder={t('adminSchedule.form.examPlaceholder')}
                options={examOptions}
                value={v.examId}
                disabled={editing}
                error={errorOf('examId')}
                hint={examSets.isSuccess && examOptions.length === 0 ? t('adminSchedule.form.examNone') : undefined}
                onChange={(e) => set('examId', e.target.value)}
              />
              <div className="adm-grid2">
                <TextField id="sched-start" label={t('adminSchedule.form.release')} type="datetime-local" required value={v.start} error={errorOf('start')} hint={timeHint} onChange={(e) => set('start', e.target.value)} />
                <TextField id="sched-end" label={t('adminSchedule.form.close')} type="datetime-local" value={v.end} error={errorOf('end')} hint={timeHint} onChange={(e) => set('end', e.target.value)} />
              </div>
              <Alert tone="info" role="none">
                {t('adminSchedule.form.examNote')}
              </Alert>
            </>
          )}

          {type !== 'exam' && (
            <>
              <TextField id="sched-title" label={t('adminSchedule.form.titleField')} required maxLength={160} value={v.title} error={errorOf('title')} onChange={(e) => set('title', e.target.value)} />
              <Textarea id="sched-description" label={t('adminSchedule.form.description')} rows={3} maxLength={2000} value={v.description} error={errorOf('description')} onChange={(e) => set('description', e.target.value)} />
            </>
          )}

          {type === 'event' && (
            <>
              <Checkbox label={t('adminSchedule.form.allDay')} checked={v.allDay} onChange={(e) => set('allDay', e.target.checked)} />
              {v.allDay ? (
                <div className="adm-grid2">
                  <TextField id="sched-startDate" label={t('adminSchedule.form.startDate')} type="date" required value={v.startDate} error={errorOf('startDate')} hint={timeHint} onChange={(e) => set('startDate', e.target.value)} />
                  <TextField id="sched-endDate" label={t('adminSchedule.form.endDate')} type="date" value={v.endDate} error={errorOf('endDate')} onChange={(e) => set('endDate', e.target.value)} />
                </div>
              ) : (
                <div className="adm-grid2">
                  <TextField id="sched-start" label={t('adminSchedule.form.start')} type="datetime-local" required value={v.start} error={errorOf('start')} hint={timeHint} onChange={(e) => set('start', e.target.value)} />
                  <TextField id="sched-end" label={t('adminSchedule.form.end')} type="datetime-local" value={v.end} error={errorOf('end')} hint={timeHint} onChange={(e) => set('end', e.target.value)} />
                </div>
              )}
              <Select
                id="sched-status"
                label={t('adminSchedule.form.status')}
                options={EVENT_STATUSES.map((s) => ({ value: s, label: t(`adminSchedule.status.${s}`) }))}
                value={v.eventStatus}
                onChange={(e) => set('eventStatus', e.target.value as AdminEventStatus)}
              />
            </>
          )}

          {type === 'course' && (
            <>
              <Select
                id="sched-status"
                label={t('adminSchedule.form.status')}
                options={COURSE_STATUSES.map((s) => ({ value: s, label: t(`adminSchedule.status.${s}`) }))}
                value={v.courseStatus}
                onChange={(e) => set('courseStatus', e.target.value as AdminCourseStatus)}
              />
              <section className="adm-sched__sessions" aria-labelledby="sched-sessions-title">
                <div className="adm-sched__sessions-head">
                  <h3 id="sched-sessions-title">{t('adminSchedule.form.sessions')}</h3>
                  {editing && <span className="adm-note">{t('adminSchedule.form.enrolled', { count: (data as AdminCourse).enrolled_count })}</span>}
                </div>
                {v.sessions.length === 0 ? (
                  <p className="adm-note">{t('adminSchedule.form.noSessions')}</p>
                ) : (
                  <ol className="adm-sched__session-list">
                    {v.sessions.map((s, i) => (
                      <li key={s.key} className="adm-sched__session">
                        <TextField
                          id={`sched-sessions-${i}-title`}
                          label={t('adminSchedule.form.sessionTitle', { n: i + 1 })}
                          value={s.title}
                          error={errorOf(`sessions.${i}.title`)}
                          onChange={(e) => setSession(i, { title: e.target.value })}
                        />
                        <TextField
                          id={`sched-sessions-${i}-start`}
                          label={t('adminSchedule.form.sessionStart', { n: i + 1 })}
                          type="datetime-local"
                          value={s.start}
                          error={errorOf(`sessions.${i}.start`)}
                          onChange={(e) => setSession(i, { start: e.target.value })}
                        />
                        <TextField
                          id={`sched-sessions-${i}-end`}
                          label={t('adminSchedule.form.sessionEnd', { n: i + 1 })}
                          type="datetime-local"
                          value={s.end}
                          error={errorOf(`sessions.${i}.end`)}
                          onChange={(e) => setSession(i, { end: e.target.value })}
                        />
                        <Button variant="ghost" size="sm" onClick={() => set('sessions', v.sessions.filter((_, j) => j !== i))}>
                          {t('adminSchedule.form.removeSession', { n: i + 1 })}
                        </Button>
                      </li>
                    ))}
                  </ol>
                )}
                {errorOf('sessions') && <p className="field__error">{errorOf('sessions')}</p>}
                <p className="adm-note">{timeHint}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={v.sessions.length >= MAX_SESSIONS}
                  onClick={() => set('sessions', [...v.sessions, { key: newRowKey(), title: '', start: '', end: '' }])}
                >
                  {t('adminSchedule.form.addSession')}
                </Button>
                <Alert tone="info" role="none">
                  {t('adminSchedule.form.courseNote')}
                </Alert>
              </section>
            </>
          )}

          <NotificationChips />
        </fieldset>
      </Card>

      <div className="adm-sticky-bar">
        <Button type="submit" loading={saving} disabled={(editing && !dirty) || saving}>
          {t('adminSchedule.form.save')}
        </Button>
        <Button variant="secondary" onClick={() => navigate(LIST_PATH)}>
          {t('adminSchedule.form.cancel')}
        </Button>
        {editing && type !== 'exam' && (
          <Button variant="danger" onClick={() => setConfirm('delete')}>
            {t('adminSchedule.form.delete')}
          </Button>
        )}
        {examHasSchedule && (
          <Button variant="danger" onClick={() => setConfirm('remove')}>
            {t('adminSchedule.form.removeSchedule')}
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirm === 'delete'}
        title={t(type === 'course' ? 'adminSchedule.form.deleteCourseTitle' : 'adminSchedule.form.deleteEventTitle')}
        description={t(type === 'course' ? 'adminSchedule.form.deleteCourseText' : 'adminSchedule.form.deleteEventText')}
        confirmLabel={t('adminSchedule.form.delete')}
        cancelLabel={t('adminSchedule.form.cancel')}
        destructive
        loading={remove.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => remove.mutate()}
      />
      <ConfirmDialog
        open={confirm === 'remove'}
        title={t('adminSchedule.form.removeTitle')}
        description={t('adminSchedule.form.removeText')}
        confirmLabel={t('adminSchedule.form.removeSchedule')}
        cancelLabel={t('adminSchedule.form.cancel')}
        destructive
        loading={removeExam.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => removeExam.mutate()}
      />
    </form>
  )
}

/** /admin/schedule/new?type=… or /admin/schedule/:type/:id: one form for scheduled exams, courses and events. */
export default function AdminScheduleFormPage() {
  const { t } = useT()
  const { type: typeParam, id } = useParams()
  const [search] = useSearchParams()
  const type: FormType = FORM_TYPES.find((v) => v === (typeParam ?? search.get('type'))) ?? 'event'
  const query = useQuery({
    queryKey: adminKeys.detail(`schedule-${type}`, id ?? 'new'),
    queryFn: ({ signal }): Promise<AdminEvent | AdminCourse | AdminExamSet> =>
      type === 'event' ? getAdminEvent(id as string, signal) : type === 'course' ? getAdminCourse(id as string, signal) : getAdminExamSet(id as string, signal),
    enabled: id !== undefined,
  })
  if (id !== undefined && query.isError) {
    const nf = isApiError(query.error) && query.error.status === 404
    return (
      <ErrorState
        variant={nf ? '404' : 'inline'}
        title={nf ? t('adminSchedule.form.notFound') : undefined}
        onRetry={nf ? undefined : () => void query.refetch()}
        homeHref={LIST_PATH}
      />
    )
  }
  if (id !== undefined && query.isPending) {
    return (
      <div className="stack" aria-busy="true">
        <AdminSeo title={t('adminSchedule.title')} />
        <Skeleton variant="title" width="40%" />
        <Skeleton variant="card" height={320} />
      </div>
    )
  }
  const data = query.data ?? null
  return (
    <>
      <AdminSeo title={data ? t('adminSchedule.form.editTitle') : t('adminSchedule.form.newTitle')} />
      {/* Saves remount the form from the refetched item (the key includes updated_at). */}
      <ScheduleForm key={data ? `${type}-${data.id}-${data.updated_at}` : `new-${type}`} type={type} data={data} />
    </>
  )
}
