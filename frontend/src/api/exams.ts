import { api, request, type QueryParams } from './client'
import type { ExamMode, ExamModule, ExamSkill, JsonObject, LocalizedText, MediaKind, QuestionType, ScoringMode } from './questionBank'
import type { Paginated } from './types'

/**
 * Typed calls for the Sprint 8 student exam API (docs/api/API_CONTRACT.md "Student exam API (Sprint 8)").
 * Nothing here ever carries an answer key during an in-progress attempt; the server decides what a result reveals.
 */

const seg = (v: string) => encodeURIComponent(v)

/** `kind` of a set served to students in Sprint 8. */
export type StudentExamKind = Extract<ExamMode, 'PRACTICE' | 'PART_TEST'>
export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED' | 'ABANDONED' | 'VOIDED'
export type AttemptResultStatus = 'PENDING' | 'COMPLETE'

/** `reason` values of the student exam endpoints. */
export type ExamReason =
  | 'entitlement_required'
  | 'mode_not_allowed'
  | 'idempotency_key_reuse'
  | 'attempt_taken_over'
  | 'attempt_expired'
  | 'attempt_closed'
  | 'attempt_not_finished'
  | 'audio_already_played'

/* ---------- Config snapshot (allowlisted groups; any key may be missing: the strictest value applies) ---------- */

export interface AttemptConfig {
  timer?: { scope?: 'none' | 'attempt' | 'section' | 'part'; seconds?: number | null; enforced?: boolean; review_seconds?: number | null }
  navigation?: { order?: 'free' | 'forward_only'; return_to_previous_section?: boolean }
  feedback?: { mode?: 'immediate' | 'after_submit' | 'none'; explanations?: boolean }
  audio?: { replay?: boolean; pausable?: boolean }
  review?: { flagging?: boolean; highlight?: boolean; notes?: boolean }
  retry?: { allowed?: boolean }
  autosave?: { interval_ms?: number; grace_seconds?: number }
}

/* ---------- Catalog ---------- */

export interface ExamRef {
  id: string
  slug: string
  title: string
  kind: ExamMode
  skill: ExamSkill | null
  module: ExamModule
  version: number
}

export interface ExamAccess {
  allowed: boolean
  feature_key: string | null
  cost: number
  /** What a start is charged to now: paid access, a free trial attempt, or null when not allowed. Absent in older responses. */
  via?: 'PACKAGE' | 'TRIAL' | null
  /** The account's free trial attempts for this exam's skill (null when none or absent). */
  trial_remaining?: number | null
  trial_total?: number | null
}

export interface StudentExam extends ExamRef {
  question_count: number
  access: ExamAccess | null
  active_attempt_id: string | null
}

export interface StudentExamPart {
  label: string
  position: number
  instruction: string | null
  question_count: number
}

export interface StudentExamSection {
  title: string
  skill: ExamSkill
  position: number
  parts: StudentExamPart[]
}

export interface StudentExamDetail extends StudentExam {
  config: AttemptConfig
  time_limit_seconds: number | null
  sections: StudentExamSection[]
}

export interface StudentExamParams extends QueryParams {
  kind?: StudentExamKind | ''
  skill?: 'LISTENING' | 'READING'
  module?: ExamModule | ''
  q?: string
  page?: number
  per_page?: number
}

export const listStudentExams = (params: StudentExamParams, signal?: AbortSignal) =>
  api.get<Paginated<StudentExam>>('/api/v1/exams', { query: params, signal })

export const getStudentExam = (slug: string, signal?: AbortSignal) =>
  api.get<{ data: StudentExamDetail }>(`/api/v1/exams/${seg(slug)}`, { signal }).then((r) => r.data)

/* ---------- Attempt content (student-safe) ---------- */

export interface StudentMedia {
  id: string
  kind: MediaKind
  mime_type: string
  duration_ms: number | null
  width: number | null
  height: number | null
  alt_text: LocalizedText | null
}

export interface StudentPassage {
  id: string
  skill: ExamSkill
  title: string
  body: string | null
  audio: StudentMedia | null
  /** Present only in a result review when explanations are allowed. */
  transcript?: string | null
}

export interface QuestionResult {
  answer: string | null
  is_correct: boolean
  marks_awarded: number
  /** Only when the attempt's feedback allows explanations. */
  correct_answers?: string[]
  explanation?: string | LocalizedText | null
}

export interface StudentQuestion {
  id: string
  position: number
  marks: number
  slot_label: string | null
  payload: JsonObject | unknown[]
  number: number | null
  result?: QuestionResult
}

export interface StudentGroup {
  id: string
  skill: ExamSkill
  question_type: QuestionType
  title: string
  instruction: string | null
  scoring_mode: ScoringMode
  payload: JsonObject | unknown[]
  passage_id: string | null
  questions: StudentQuestion[]
}

export interface StudentItem {
  position: number
  number_start: number | null
  number_end: number | null
  group: StudentGroup
}

export interface StudentPart {
  label: string
  position: number
  instruction: string | null
  passage: StudentPassage | null
  items: StudentItem[]
}

export interface StudentSection {
  title: string
  skill: ExamSkill
  position: number
  parts: StudentPart[]
}

export interface StudentContent {
  sections: StudentSection[]
}

export interface AttemptAnswer {
  question_id: string
  value: string | null
  client_seq: number
  flagged: boolean
}

export interface AttemptPosition {
  question_id?: string
  number?: number
  part?: number
}

export interface StudentAttempt {
  id: string
  mode: ExamMode
  status: AttemptStatus
  result_status: AttemptResultStatus
  exam: ExamRef
  config: AttemptConfig
  started_at: string
  deadline_at: string | null
  submitted_at: string | null
  expired_at: string | null
  server_now: string
  last_position: AttemptPosition | null
  answers: AttemptAnswer[]
  /** Only while IN_PROGRESS. */
  content: StudentContent | null
}

/* ---------- Start / resume ---------- */

export interface StartAttemptBody {
  mode: StudentExamKind
  client_id: string
}

export interface StartAttemptResult {
  attempt: StudentAttempt
  resumed: boolean
}

export const startAttempt = (slug: string, body: StartAttemptBody, idempotencyKey: string) =>
  request<{ data: StudentAttempt; meta?: { resumed?: boolean } }>(`/api/v1/exams/${seg(slug)}/attempts`, {
    method: 'POST',
    body,
    headers: { 'Idempotency-Key': idempotencyKey },
  }).then((r): StartAttemptResult => ({ attempt: r.data, resumed: r.meta?.resumed === true }))

export const getAttempt = (id: string, signal?: AbortSignal) =>
  api.get<{ data: StudentAttempt }>(`/api/v1/attempts/${seg(id)}`, { signal }).then((r) => r.data)

export const resumeAttempt = (id: string, clientId: string, signal?: AbortSignal) =>
  api
    .post<{ data: StudentAttempt }>(`/api/v1/attempts/${seg(id)}/resume`, { client_id: clientId }, { signal })
    .then((r) => r.data)

/* ---------- Autosave and submit ---------- */

export interface AnswerWrite {
  question_id: string
  client_seq: number
  value?: string | null
  flagged?: boolean
}

export interface SaveAnswersBody {
  client_id: string
  answers: AnswerWrite[]
  last_position?: AttemptPosition
}

export interface SaveAnswersResult {
  server_now: string
  deadline_at: string | null
  status: AttemptStatus
  results: { question_id: string; applied: boolean; client_seq: number }[]
}

export const saveAnswers = (id: string, body: SaveAnswersBody, signal?: AbortSignal) =>
  api.put<{ data: SaveAnswersResult }>(`/api/v1/attempts/${seg(id)}/answers`, body, { signal }).then((r) => r.data)

export interface AttemptScore {
  raw_score: number
  raw_max: number
  percentage: number
}

export interface StudentAttemptResult {
  attempt: {
    id: string
    mode: ExamMode
    status: AttemptStatus
    started_at: string
    submitted_at: string | null
    expired_at: string | null
    time_taken_seconds: number | null
    exam: ExamRef
  }
  score: (AttemptScore & { source: string; status: string }) | null
  /** Always null in Sprint 8. */
  band: number | null
  /** Null when the attempt's feedback mode is `none`. */
  review: StudentContent | null
}

/** `client_id` is required whenever `answers` is sent; a plain submit of the saved answers may omit it (owner check only). */
export const submitAttempt = (id: string, body: { client_id?: string; answers?: AnswerWrite[] }) =>
  api.post<{ data: StudentAttemptResult }>(`/api/v1/attempts/${seg(id)}/submit`, body).then((r) => r.data)

export const getAttemptResult = (id: string, signal?: AbortSignal) =>
  api.get<{ data: StudentAttemptResult }>(`/api/v1/attempts/${seg(id)}/result`, { signal }).then((r) => r.data)

/* ---------- History ---------- */

export interface AttemptSummary {
  id: string
  mode: ExamMode
  status: AttemptStatus
  result_status: AttemptResultStatus
  exam: ExamRef
  started_at: string
  deadline_at: string | null
  submitted_at: string | null
  expired_at: string | null
  score: AttemptScore | null
}

export interface AttemptListParams extends QueryParams {
  status?: AttemptStatus | ''
  mode?: StudentExamKind | ''
  page?: number
  per_page?: number
}

export const listAttempts = (params: AttemptListParams, signal?: AbortSignal) =>
  api.get<Paginated<AttemptSummary>>('/api/v1/attempts', { query: params, signal })

/* ---------- Media ---------- */

export interface MediaGrant {
  url: string
  expires_at: string
  replay_allowed: boolean
  pausable: boolean
}

export const grantMedia = (attemptId: string, mediaId: string, clientId: string, signal?: AbortSignal) =>
  api
    .post<{ data: MediaGrant }>(`/api/v1/attempts/${seg(attemptId)}/media/${seg(mediaId)}/grant`, { client_id: clientId }, { signal })
    .then((r) => r.data)
