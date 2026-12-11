import { api } from './client'
import type { AttemptStatus } from './exams'
import type { ExamMode, ExamSkill } from './questionBank'
import type { Streak } from './vocabulary'

/** Learner progress summary (ADR-018, `GET /api/v1/progress/summary`). Bands are practice estimates. */

export type ProgressRange = 'week' | 'month' | 'quarter' | 'all'

export interface SkillTrendPoint {
  date: string
  band: number | null
  /** Fraction 0..1. */
  accuracy: number | null
}

export interface SkillProgress {
  skill: ExamSkill
  attempts: number
  latest_band: number | null
  /** Mean band of the attempts of this skill started in the range; null without one. Absent in older responses. */
  average_band?: number | null
  /** Fraction 0..1 (0.625 = 62.5%). */
  average_accuracy: number | null
  trend: SkillTrendPoint[]
}

export interface StudyDay {
  /** YYYY-MM-DD in the summary's timezone. */
  date: string
  seconds: number
  attempts: number
}

export interface ProgressHistoryItem {
  attempt_id: string
  status: AttemptStatus
  mode: ExamMode
  started_at: string
  submitted_at: string | null
  raw_score: number | null
  raw_max: number | null
  band: number | null
  exam: { title: string; slug: string; skill: ExamSkill | null; kind: ExamMode; thumbnail_url: string | null }
}

export interface ProgressSummary {
  range: ProgressRange
  from: string | null
  to: string
  timezone: string
  tests_taken: { count: number; previous: number | null }
  latest_band: { band: number; skill: ExamSkill; at: string; previous: number | null } | null
  skills: SkillProgress[]
  study: { total_seconds: number; streak: Streak; by_day: StudyDay[] }
  history: ProgressHistoryItem[]
}

export const getProgressSummary = (range: ProgressRange, signal?: AbortSignal) =>
  api.get<{ data: ProgressSummary }>('/api/v1/progress/summary', { query: { range }, signal }).then((r) => r.data)

/** Records whether the authenticated learner is actively viewing the student website. */
export const heartbeatStudyTime = (active: boolean) => api.post<void>('/api/v1/progress/heartbeat', { active })
