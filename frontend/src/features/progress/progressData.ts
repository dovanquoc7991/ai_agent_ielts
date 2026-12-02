import type { MessageKey } from '../../i18n/types'

export type ProgressRange = 'week' | 'month' | 'quarter' | 'all'
export type PerformanceTopic = 'overall' | 'listening' | 'reading' | 'writing' | 'speaking'
export type SkillTopic = Exclude<PerformanceTopic, 'overall'>
export type ActivityRange = 'week' | 'month' | 'quarter' | 'year'

export interface PerformancePoint {
  overall: number
  listening: number
  reading: number
  writing: number
  speaking: number
  target: number
}

export const PROGRESS_RANGES: readonly ProgressRange[] = ['week', 'month', 'quarter', 'all']

export const OVERVIEW_BY_RANGE: Record<
  ProgressRange,
  { tests: number; testsChange: number | null; studyMinutes: number; studyChange: number | null }
> = {
  week: { tests: 4, testsChange: 1, studyMinutes: 380, studyChange: 15 },
  month: { tests: 13, testsChange: 2, studyMinutes: 1370, studyChange: 12 },
  quarter: { tests: 38, testsChange: 6, studyMinutes: 3670, studyChange: 18 },
  all: { tests: 126, testsChange: null, studyMinutes: 11070, studyChange: null },
}

export const PERFORMANCE_HISTORY: readonly PerformancePoint[] = [
  { overall: 4.0, listening: 4.1, reading: 3.8, writing: 3.5, speaking: 3.8, target: 7.5 },
  { overall: 4.4, listening: 4.7, reading: 4.3, writing: 4.0, speaking: 4.3, target: 7.5 },
  { overall: 4.8, listening: 5.2, reading: 4.7, writing: 4.5, speaking: 4.8, target: 7.5 },
  { overall: 5.4, listening: 5.8, reading: 5.1, writing: 5.0, speaking: 5.3, target: 7.5 },
  { overall: 6.0, listening: 6.5, reading: 5.6, writing: 5.5, speaking: 5.9, target: 7.5 },
  { overall: 6.5, listening: 7.0, reading: 6.0, writing: 6.0, speaking: 6.5, target: 7.5 },
]

export const SKILL_PROGRESS: readonly {
  skill: SkillTopic
  current: number
  change: number
  target: number
}[] = [
  { skill: 'listening', current: 7.0, change: 0.5, target: 7.5 },
  { skill: 'reading', current: 6.0, change: 0.5, target: 7.0 },
  { skill: 'writing', current: 6.0, change: 0, target: 7.0 },
  { skill: 'speaking', current: 6.5, change: 0.5, target: 7.5 },
]

export const ACTIVITY_BY_DAY: readonly { dayKey: MessageKey; minutes: number }[] = [
  { dayKey: 'progressPage.days.mon', minutes: 45 },
  { dayKey: 'progressPage.days.tue', minutes: 70 },
  { dayKey: 'progressPage.days.wed', minutes: 50 },
  { dayKey: 'progressPage.days.thu', minutes: 80 },
  { dayKey: 'progressPage.days.fri', minutes: 40 },
  { dayKey: 'progressPage.days.sat', minutes: 95 },
  { dayKey: 'progressPage.days.sun', minutes: 0 },
]

export const ACTIVITY_HISTORY_BY_MONTH: readonly number[] = [580, 640, 700, 760, 800, 840, 880, 920, 1280, 1100, 1200, 1370]
export const ACTIVITY_HISTORY_BY_WEEK: readonly number[] = [215, 250, 235, 275, 265, 290, 245, 305, 280, 320, 295, 340, 355]
export const ACTIVITY_RANGES: readonly ActivityRange[] = ['week', 'month', 'quarter', 'year']
export const WEEKLY_STUDY_GOAL_MINUTES = 480
export const DAILY_STUDY_GOAL_MINUTES = 60

export const COURSE_PROGRESS: readonly {
  nameKey: MessageKey
  resourceId: string
  completedLessons: number
  lessonCount: number
  durationMinutes: number
  status: 'in-progress' | 'completed'
  completedAtDaysAgo?: number
  assessmentScore?: number
}[] = [
  {
    nameKey: 'progressPage.courses.items.writing',
    resourceId: 'writing-task-two-course',
    completedLessons: 5,
    lessonCount: 8,
    durationMinutes: 200,
    status: 'in-progress',
  },
  {
    nameKey: 'progressPage.courses.items.vocabulary',
    resourceId: 'vocabulary-article-course',
    completedLessons: 3,
    lessonCount: 5,
    durationMinutes: 70,
    status: 'in-progress',
  },
  {
    nameKey: 'progressPage.courses.items.speaking',
    resourceId: 'speaking-confidence-course',
    completedLessons: 6,
    lessonCount: 6,
    durationMinutes: 210,
    status: 'completed',
    completedAtDaysAgo: 18,
    assessmentScore: 94,
  },
]

export const TEST_HISTORY: readonly {
  title: string
  typeKey: MessageKey
  resourceId: string
  daysAgo: number
  overall: number
  change: number | null
}[] = [
  {
    title: 'IELTS Mock Test 04',
    typeKey: 'progressPage.history.fullTest',
    resourceId: 'cambridge-academic-07',
    daysAgo: 3,
    overall: 6.5,
    change: 0.5,
  },
  {
    title: 'Matching Headings: Find the Main Idea',
    typeKey: 'progressPage.history.reading',
    resourceId: 'reading-matching-headings',
    daysAgo: 14,
    overall: 6.0,
    change: 0.5,
  },
  {
    title: 'Maps & Directions: Listening Practice',
    typeKey: 'progressPage.history.listening',
    resourceId: 'listening-maps',
    daysAgo: 21,
    overall: 6.0,
    change: 0.5,
  },
  {
    title: 'Cue Cards: People & Experiences',
    typeKey: 'progressPage.history.speaking',
    resourceId: 'speaking-part-two',
    daysAgo: 37,
    overall: 5.5,
    change: -0.5,
  },
  {
    title: 'Writing Task 2 Assessment',
    typeKey: 'progressPage.history.writing',
    resourceId: 'writing-task-two-course',
    daysAgo: 48,
    overall: 6.0,
    change: 0,
  },
]
