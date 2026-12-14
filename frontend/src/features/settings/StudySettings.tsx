import { useEffect, useRef, useState } from 'react'
import { updateMe, type LearningGoals, type User } from '../../api'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { useAuth } from '../auth/authContext'
import { useThrottle } from '../auth/throttle'
import { BAND_PILLS, DAYS_PER_WEEK, daysPerWeekOf, deriveGoals, effectiveGoals, GOAL_LIMITS, SUGGESTED_DAYS } from '../goals/goals'
import { formatDuration } from '../library/libraryUtils'
import { dateBounds, isValidIsoDate } from '../onboarding/dates'
import { formatBand } from '../onboarding/options'
import { Segmented, SettingRow, SettingsSection } from './SettingsControls'
import { useSaveFeedback } from './useSaveFeedback'

/** Daily goal choices of the Settings page, in minutes (inside GOAL_LIMITS.daily). */
const DAILY_CHOICES: readonly number[] = [15, 30, 60, 120].filter((m) => m >= GOAL_LIMITS.daily.min && m <= GOAL_LIMITS.daily.max)
/** Translated messages for a 422 on each field (the server's own text is English only). */
const FIELD_MESSAGES: Partial<Record<string, MessageKey>> = {
  daily_study_minutes: 'goals.errors.range.daily',
  weekly_study_minutes: 'goals.errors.weeklyBelowDaily',
  monthly_study_minutes: 'goals.errors.monthlyBelowWeekly',
  target_band: 'onboarding.errors.bandRequired',
  exam_date: 'onboarding.errors.examRange',
}
/** Quiet time before a change is sent: arrow keys through a choice group or typing a date send one request. */
const SAVE_DELAY_MS = 400
const DAY_MS = 86_400_000

/** Whole days from today (local) to an ISO date; negative once it has passed. */
function daysUntil(iso: string, today = new Date()): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Math.round((new Date(y, m - 1, d).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / DAY_MS)
}

type GoalsPatch = Partial<Pick<LearningGoals, 'daily_study_minutes' | 'weekly_study_minutes' | 'monthly_study_minutes' | 'target_band' | 'exam_date'>>

/**
 * Daily study goal, target band and exam date, saved with PATCH /me shortly after each change. The signed-in user is
 * updated at once (every goal card and the rail follow). Changes made close together are sent as one request. Requests
 * are numbered: a reply is shown only when no newer request is still pending, and a failure restores the last value
 * the server confirmed (never a value that was only shown while saving). Changing the daily goal keeps the learner's
 * days per week (or the suggested 5), as the goals dialog does.
 */
export function StudySettings() {
  const { t } = useT()
  const { user, setUser } = useAuth()
  const throttle = useThrottle('settings-study')
  const feedback = useSaveFeedback(FIELD_MESSAGES, throttle)
  const stored = user?.learning_goals
  const examDate = stored?.exam_date ?? ''
  // The date as typed: only a complete date in range is saved; clearing it saves on blur.
  const [draftDate, setDraftDate] = useState(examDate)
  const [dateError, setDateError] = useState<string | null>(null)

  /** Last user the server confirmed (taken from the cache whenever nothing is pending). */
  const confirmed = useRef<User | null>(null)
  const confirmedSeq = useRef(0)
  const seq = useRef(0)
  const inFlight = useRef(new Set<number>())
  const queued = useRef<GoalsPatch>({})
  const timer = useRef<number | undefined>(undefined)

  const flush = () => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    const patch = queued.current
    queued.current = {}
    if (Object.keys(patch).length === 0) return
    const mine = ++seq.current
    inFlight.current.add(mine)
    // Newer work still pending: its own reply decides what is shown.
    const superseded = () => [...inFlight.current].some((n) => n > mine) || Object.keys(queued.current).length > 0
    updateMe(patch)
      .then((res) => {
        inFlight.current.delete(mine)
        if (mine > confirmedSeq.current) {
          confirmed.current = res.data
          confirmedSeq.current = mine
        }
        if (superseded()) return
        setUser(res.data)
        feedback.saved()
      })
      .catch((err: unknown) => {
        inFlight.current.delete(mine)
        feedback.failed(err)
        if (superseded() || !confirmed.current) return
        setUser(confirmed.current)
        setDraftDate(confirmed.current.learning_goals.exam_date ?? '')
      })
  }
  // A change still waiting when the page is left is sent anyway.
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })
  useEffect(() => () => flushRef.current(), [])

  if (!user) return null
  const goals = effectiveGoals(stored)
  const band = formatBand(stored?.target_band)

  const change = (patch: GoalsPatch, delay = SAVE_DELAY_MS) => {
    if (throttle.locked) return
    if (inFlight.current.size === 0 && Object.keys(queued.current).length === 0) {
      confirmed.current = user
      confirmedSeq.current = seq.current
    }
    queued.current = { ...queued.current, ...patch }
    setUser({ ...user, learning_goals: { ...user.learning_goals, ...patch } })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, delay)
  }

  const chooseDaily = (daily: number) => {
    const derived = deriveGoals(daily, daysPerWeekOf(goals) ?? SUGGESTED_DAYS)
    change({ daily_study_minutes: derived.daily, weekly_study_minutes: derived.weekly, monthly_study_minutes: derived.monthly })
  }
  const chooseDays = (days: number) => {
    const derived = deriveGoals(goals.daily, days)
    change({ daily_study_minutes: derived.daily, weekly_study_minutes: derived.weekly, monthly_study_minutes: derived.monthly })
  }
  const chooseBand = (value: string) => change({ target_band: Number(value) })
  const dateProblem = (value: string): string | null => {
    if (value === '') return null
    if (!isValidIsoDate(value)) return t('onboarding.errors.dateInvalid')
    const { examMin, examMax } = dateBounds()
    // Only a new date is range-checked: a saved date may have passed since.
    return value !== examDate && (value < examMin || value > examMax) ? t('onboarding.errors.examRange') : null
  }
  // A date input reports '' while a part is being edited, so an empty value is only a "clear" once the field is left.
  const typeDate = (value: string) => {
    setDraftDate(value)
    if (value === '' || dateProblem(value)) return
    setDateError(null)
    if (value !== examDate) change({ exam_date: value })
  }
  const leaveDate = () => {
    const problem = dateProblem(draftDate)
    setDateError(problem)
    if (!problem && draftDate === '' && examDate !== '') change({ exam_date: null }, 0)
  }

  // A saved value outside the choices stays selectable as an extra option.
  const dailyOptions = [...DAILY_CHOICES, ...(DAILY_CHOICES.includes(goals.daily) ? [] : [goals.daily])]
    .sort((a, b) => a - b)
    .map((m) => ({ value: m, label: formatDuration(m, t) }))
  const bandOptions = [
    ...BAND_PILLS.map((b) => formatBand(b)),
    ...(band !== '' && !BAND_PILLS.some((b) => formatBand(b) === band) ? [band] : []),
  ].map((b) => ({ value: b, label: b }))
  const bounds = dateBounds()
  const days = examDate && isValidIsoDate(examDate) ? daysUntil(examDate) : null
  const daysText =
    days === null
      ? null
      : days < 0
        ? t('settings.study.examPassed')
        : days === 0
          ? t('settings.study.examToday')
          : days === 1
            ? t('dashboardHome.goal.dayLeft')
            : t('dashboardHome.goal.daysLeft', { count: days })

  return (
    <SettingsSection id="study" title={t('settings.study.title')} description={t('settings.study.description')}>
      <SettingRow id="settings-daily" label={t('settings.study.daily')} description={t('settings.study.dailyHint')}>
        <Segmented
          labelledBy="settings-daily-label"
          describedBy="settings-daily-desc"
          options={dailyOptions}
          value={goals.daily}
          onChange={chooseDaily}
          disabled={throttle.locked}
        />
      </SettingRow>
      <SettingRow id="settings-days" label={t('settings.study.days')} description={t('settings.study.daysHint')}>
        <Segmented<number>
          labelledBy="settings-days-label"
          describedBy="settings-days-desc"
          options={DAYS_PER_WEEK.map((d) => ({ value: d, label: String(d) }))}
          // Weekly and monthly goals set by hand match no number of days: nothing is selected then.
          value={daysPerWeekOf(goals) ?? undefined}
          onChange={chooseDays}
          disabled={throttle.locked}
        />
      </SettingRow>
      <SettingRow id="settings-band" label={t('settings.study.band')} description={t('settings.study.bandHint')}>
        <Segmented
          labelledBy="settings-band-label"
          describedBy="settings-band-desc"
          options={bandOptions}
          value={band === '' ? undefined : band}
          onChange={chooseBand}
          disabled={throttle.locked}
        />
      </SettingRow>
      <SettingRow
        id="settings-exam-date"
        label={t('settings.study.examDate')}
        description={
          <>
            <p>{t('settings.study.examDateHint')}</p>
            {daysText && <p className="settings-row__note">{daysText}</p>}
            {dateError && (
              <p className="field__error" role="alert">
                {dateError}
              </p>
            )}
          </>
        }
      >
        <input
          type="date"
          className="field__input settings-date"
          aria-labelledby="settings-exam-date-label"
          aria-describedby="settings-exam-date-desc"
          aria-invalid={dateError ? true : undefined}
          min={bounds.examMin}
          max={bounds.examMax}
          value={draftDate}
          disabled={throttle.locked}
          onChange={(e) => typeDate(e.target.value)}
          onBlur={leaveDate}
        />
      </SettingRow>
    </SettingsSection>
  )
}
