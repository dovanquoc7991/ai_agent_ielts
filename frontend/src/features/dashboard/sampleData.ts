import type { EmojiName } from '../../components/ui/emojiAssets'
import type { MessageKey } from '../../i18n/types'

/*
 * Static sample data for dashboard blocks that have no backend yet (shown with a "Sample data" tag).
 * Dates are offsets from today so the sample never looks stale. Replace block by block when the
 * matching APIs exist.
 */

export type Skill = 'listening' | 'reading' | 'writing' | 'speaking'

export const SKILLS: readonly Skill[] = ['listening', 'reading', 'writing', 'speaking']

export const SKILL_EMOJI: Record<Skill, EmojiName> = {
  listening: 'headphone',
  reading: 'open-book',
  writing: 'writing-hand',
  speaking: 'microphone',
}

/** Interim chart colour per series (design-system README, until chart tokens exist). */
export const SERIES_TOKEN: Record<Skill | 'overall', string> = {
  overall: 'primary',
  listening: 'info',
  reading: 'success',
  writing: 'accent',
  speaking: 'warning',
}

export interface BandPoint {
  daysAgo: number
  overall: number
  listening: number
  reading: number
  writing: number
  speaking: number
}

/** Every two weeks over the last 3 months, oldest first. The last point is "now". */
export const BAND_HISTORY: readonly BandPoint[] = [
  { daysAgo: 84, overall: 5.5, listening: 6.0, reading: 6.0, writing: 5.0, speaking: 5.0 },
  { daysAgo: 70, overall: 5.5, listening: 6.0, reading: 6.5, writing: 5.0, speaking: 5.5 },
  { daysAgo: 56, overall: 6.0, listening: 6.0, reading: 6.5, writing: 5.0, speaking: 5.5 },
  { daysAgo: 42, overall: 6.0, listening: 6.5, reading: 6.5, writing: 5.5, speaking: 5.5 },
  { daysAgo: 28, overall: 6.0, listening: 6.0, reading: 7.0, writing: 6.0, speaking: 5.5 },
  { daysAgo: 14, overall: 6.5, listening: 6.5, reading: 7.0, writing: 6.0, speaking: 5.5 },
  { daysAgo: 0, overall: 6.5, listening: 6.5, reading: 7.0, writing: 5.5, speaking: 6.0 },
]

export const LATEST_BANDS = BAND_HISTORY[BAND_HISTORY.length - 1]
/** The comparison point for "since last month" deltas. */
export const MONTH_AGO_BANDS = BAND_HISTORY[BAND_HISTORY.length - 3]

export const GOAL: { target: number; examInDays: number } = { target: 7.5, examInDays: 45 }

export interface ActivityRow {
  id: string
  skill: Skill
  nameKey: MessageKey
}

export const CONTINUE_LEARNING: readonly (ActivityRow & { percent: number })[] = [
  { id: 'listening-4', skill: 'listening', nameKey: 'dashboardHome.sample.listeningTest', percent: 60 },
  { id: 'reading-2', skill: 'reading', nameKey: 'dashboardHome.sample.readingTest', percent: 35 },
  { id: 'writing-t2', skill: 'writing', nameKey: 'dashboardHome.sample.writingTask', percent: 10 },
]

export const TODAY_PLAN: readonly { id: string; labelKey: MessageKey; done: boolean }[] = [
  { id: 'vocab', labelKey: 'dashboardHome.plan.tasks.vocab', done: true },
  { id: 'listening', labelKey: 'dashboardHome.plan.tasks.listening', done: true },
  { id: 'reading', labelKey: 'dashboardHome.plan.tasks.reading', done: false },
  { id: 'speaking', labelKey: 'dashboardHome.plan.tasks.speaking', done: false },
]

export const VOCABULARY: { due: number; learning: number; mastered: number } = { due: 18, learning: 42, mastered: 126 }

/** `ai`: scored by AI (an estimate, marked with "*"). */
export const RECENT_RESULTS: readonly (ActivityRow & { daysAgo: number; band: number; ai: boolean })[] = [
  { id: 'r1', skill: 'reading', nameKey: 'dashboardHome.sample.readingTest', daysAgo: 1, band: 7.0, ai: false },
  { id: 'r2', skill: 'writing', nameKey: 'dashboardHome.sample.writingTask', daysAgo: 2, band: 5.5, ai: true },
  { id: 'r3', skill: 'listening', nameKey: 'dashboardHome.sample.listeningTest', daysAgo: 4, band: 6.5, ai: false },
  { id: 'r4', skill: 'speaking', nameKey: 'dashboardHome.sample.speakingTest', daysAgo: 6, band: 6.0, ai: true },
]

export const AI_FEEDBACK = { skill: 'writing' as Skill, band: 5.5 }

export const RECOMMENDED: readonly { id: string; emoji: EmojiName; nameKey: MessageKey }[] = [
  { id: 'rec-listening', emoji: 'headphone', nameKey: 'dashboardHome.sample.recListening' },
  { id: 'rec-writing', emoji: 'writing-hand', nameKey: 'dashboardHome.sample.recWriting' },
  { id: 'rec-vocab', emoji: 'brain', nameKey: 'dashboardHome.sample.recVocab' },
]

export const COURSES: readonly { id: string; nameKey: MessageKey; percent: number }[] = [
  { id: 'course-writing', nameKey: 'dashboardHome.sample.courseWriting', percent: 40 },
  { id: 'course-speaking', nameKey: 'dashboardHome.sample.courseSpeaking', percent: 15 },
]
