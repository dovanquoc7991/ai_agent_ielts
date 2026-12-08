import type { LearningGoals } from '../../api'
import type { MessageKey } from '../../i18n/types'

/** Study time goals in minutes. DOM-free so a mobile client can reuse it. */
export interface StudyGoals {
  daily: number
  weekly: number
  monthly: number
}
export type GoalPeriod = keyof StudyGoals

export const GOAL_PERIODS: readonly GoalPeriod[] = ['daily', 'weekly', 'monthly']

/** Used while the learner has not set a goal (the server stores null). */
export const DEFAULT_GOALS: StudyGoals = { daily: 60, weekly: 480, monthly: 1800 }

/** Server limits (PATCH /me); the server stays authoritative. */
export const GOAL_LIMITS: Record<GoalPeriod, { min: number; max: number }> = {
  daily: { min: 5, max: 720 },
  weekly: { min: 5, max: 5040 },
  monthly: { min: 5, max: 21600 },
}

/** API field of each goal. */
export const GOAL_FIELDS: Record<GoalPeriod, 'daily_study_minutes' | 'weekly_study_minutes' | 'monthly_study_minutes'> = {
  daily: 'daily_study_minutes',
  weekly: 'weekly_study_minutes',
  monthly: 'monthly_study_minutes',
}

/** The goals in force: the learner's value, or the default where none is set. */
export function effectiveGoals(goals: Partial<LearningGoals> | null | undefined): StudyGoals {
  const pick = (period: GoalPeriod) => {
    const value = goals?.[GOAL_FIELDS[period]]
    return typeof value === 'number' && value > 0 ? value : DEFAULT_GOALS[period]
  }
  return { daily: pick('daily'), weekly: pick('weekly'), monthly: pick('monthly') }
}

/** Form values as typed (strings), checked like the server: whole minutes in range, weekly >= daily, monthly >= weekly. */
export function validateGoals(values: Record<GoalPeriod, string>): Partial<Record<GoalPeriod, MessageKey>> {
  const errors: Partial<Record<GoalPeriod, MessageKey>> = {}
  const numbers: Partial<StudyGoals> = {}
  for (const period of GOAL_PERIODS) {
    const raw = values[period].trim()
    const n = Number(raw)
    const { min, max } = GOAL_LIMITS[period]
    if (raw === '' || !/^\d+$/.test(raw) || n < min || n > max) errors[period] = `goals.errors.range.${period}`
    else numbers[period] = n
  }
  if (!errors.weekly && numbers.daily !== undefined && numbers.weekly !== undefined && numbers.weekly < numbers.daily) {
    errors.weekly = 'goals.errors.weeklyBelowDaily'
  }
  if (!errors.monthly && numbers.weekly !== undefined && numbers.monthly !== undefined && numbers.monthly < numbers.weekly) {
    errors.monthly = 'goals.errors.monthlyBelowWeekly'
  }
  return errors
}

/* ---------- Casual dialog presets ---------- */

export type PresetKey = 'light' | 'steady' | 'focused' | 'boost'

/** Daily study presets of the goals dialog, in minutes. */
export const DAILY_PRESETS: readonly { key: PresetKey; minutes: number }[] = [
  { key: 'light', minutes: 30 },
  { key: 'steady', minutes: 60 },
  { key: 'focused', minutes: 90 },
  { key: 'boost', minutes: 120 },
]

export const DAYS_PER_WEEK: readonly number[] = [3, 4, 5, 6, 7]

/** What the dialog suggests to a learner who has never set goals: 60 minutes, 5 days a week. */
export const SUGGESTED_DAILY = 60
export const SUGGESTED_DAYS = 5

/** Target band pills of the dialog; a saved band outside this list is kept as an extra pill. */
export const BAND_PILLS: readonly number[] = [5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9]

/** The preset whose minutes match a daily goal, or null (a custom value). */
export function presetFor(minutes: number): PresetKey | null {
  return DAILY_PRESETS.find((p) => p.minutes === minutes)?.key ?? null
}

/** Weekly = daily x days; monthly = weekly x 30/7, rounded to a multiple of 5 minutes. */
export function deriveGoals(daily: number, daysPerWeek: number): StudyGoals {
  const weekly = daily * daysPerWeek
  return { daily, weekly, monthly: Math.round((weekly * 30) / 7 / 5) * 5 }
}

/** The days per week (3-7) that produce these goals exactly, or null when they were set by hand. */
export function daysPerWeekOf(goals: StudyGoals): number | null {
  const days = DAYS_PER_WEEK.find((d) => {
    const derived = deriveGoals(goals.daily, d)
    return derived.weekly === goals.weekly && derived.monthly === goals.monthly
  })
  return days ?? null
}

/** Share of a goal reached, as a whole percent capped at 100. */
export function goalPercent(studyMinutes: number, goalMinutes: number): number {
  return Math.min(100, Math.round((studyMinutes / goalMinutes) * 100))
}

/** Today's share of the daily goal from the progress summary's days (today is the last one). */
export function todayGoalPercent(days: readonly { seconds: number }[], dailyGoal: number): number {
  return goalPercent(Math.round((days[days.length - 1]?.seconds ?? 0) / 60), dailyGoal)
}
