import { api, request, type QueryParams } from './client'
import type { ExamMode, ExamModule, ExamSkill, JsonObject, LocalizedText, MediaKind, QuestionType, ScoringMode } from './questionBank'
import type { BundleRef } from './bundles'
import type { PlanTier } from './plan'
import type { SpeakingReason, SpeakingResult, SpeakingTiming } from './speaking'
import type { Paginated } from './types'

/**
 * Typed calls for the Sprint 8 student exam API (docs/api/API_CONTRACT.md "Student exam API (Sprint 8)").
 * Nothing here ever carries an answer key during an in-progress attempt; the server decides what a result reveals.
 */

const seg = (v: string) => encodeURIComponent(v)

/** Release window of a scheduled exam: a new start is allowed only while OPEN (continuing is always allowed). */
export interface ExamSchedule {
  starts_at: string | null
  ends_at: string | null
  state: 'UPCOMING' | 'OPEN' | 'CLOSED'
}

/** Latest completed attempt of an exam, as the catalog reports it. */
export interface LastResult {
  attempt_id: string
  submitted_at: string
  /** Null when no score is available (e.g. not scored yet). */
  score: AttemptScore | null
}

/** `kind` of a set served to students (ADR-018: full tests, skill tests and part tests). */
export type StudentExamKind = ExamMode
export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED' | 'ABANDONED' | 'VOIDED'
export type AttemptResultStatus = 'PENDING' | 'COMPLETE'

/** `reason` values of the student exam endpoints. */
export type ExamReason =
  | 'quota_exceeded'
  | 'exam_not_open'
  | 'exam_closed'
  | 'mode_not_allowed'
  | 'idempotency_key_reuse'
  | 'attempt_taken_over'
  | 'attempt_expired'
  | 'attempt_closed'
  | 'attempt_not_finished'
  | 'audio_already_played'
  | WritingReason
  | SpeakingReason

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

/** Whether a new attempt may start now (ADR-018 monthly quota). Continuing an attempt is never refused. */
export interface ExamAccess {
  allowed: boolean
  /** Why a start is refused: the monthly quota, or a scheduled exam not open yet / closed (the schedule wins). */
  reason: 'quota_exceeded' | 'exam_not_open' | 'exam_closed' | 'bundle_required' | null
}

/** Not startable because the monthly quota is used up (not because of a schedule). */
export const isQuotaLocked = (access: ExamAccess | null | undefined): boolean =>
  access != null && !access.allowed && access.reason !== 'exam_not_open' && access.reason !== 'exam_closed' && access.reason !== 'bundle_required'

/** Sale-only test the learner has no active bundle for (ADR-023). */
export const isBundleLocked = (access: ExamAccess | null | undefined): boolean =>
  access != null && !access.allowed && access.reason === 'bundle_required'

/** The schedule state a refusal implies when the catalog says so, else null. */
export const gatedStateOf = (access: ExamAccess | null | undefined): 'UPCOMING' | 'CLOSED' | null =>
  access?.reason === 'exam_not_open' ? 'UPCOMING' : access?.reason === 'exam_closed' ? 'CLOSED' : null

export interface StudentExam extends ExamRef {
  /** Part labels ("Part 2") and distinct question types in authoring order, for the catalog card. Absent in older responses. */
  parts?: string[]
  question_types?: string[]
  question_count: number
  access: ExamAccess | null
  active_attempt_id: string | null
  /** Public cover art, null when none was uploaded. */
  thumbnail_url: string | null
  first_published_at: string | null
  /** Published for the first time in the last 7 days. */
  is_new: boolean
  /** Attempt time limit for the set's own mode; null = untimed. Absent in older responses. */
  time_limit_seconds?: number | null
  /** Release window set by an admin; null when the exam is not scheduled (always open). Absent in older responses. */
  schedule?: ExamSchedule | null
  /** The learner's most recent completed (submitted) attempt of this exam; null when never completed. Absent in older responses. */
  last_result?: LastResult | null
  /** The in-progress attempt, only once it counts for the monthly quota (>= 10% answered). Absent in older responses. */
  unfinished?: { attempt_id: string; answered: number; total: number } | null
  /** Sale-only set (ADR-023): needs a usable bundle grant to start. Absent in older responses. */
  sale_only?: boolean
  /** A usable bundle grant covers this set. */
  owned_via_bundle?: boolean
  /** The bundles to get it from; only when `access.reason` is `bundle_required`. */
  bundle_required?: { bundles: BundleRef[] } | null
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

export type StudentExamSort = 'title' | 'newest'

export interface StudentExamParams extends QueryParams {
  kind?: StudentExamKind | ''
  skill?: 'LISTENING' | 'READING' | 'WRITING' | 'SPEAKING'
  module?: ExamModule | ''
  /** Part tests: the part number (1-4) in the part label. */
  part?: 1 | 2 | 3 | 4
  q?: string
  /** Default `title`. */
  sort?: StudentExamSort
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
  /** Speaking questions only: the part and the countdowns. */
  timing?: SpeakingTiming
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

/* ---------- Monthly quota refusal ---------- */

/** `quota` of a 403 `quota_exceeded` start refusal (sent top-level; ApiError keeps it as `data.quota`). */
export interface QuotaRefusal {
  limit: number | null
  used: number
  open: number
  remaining: number | null
  tier: PlanTier
  resets_at: string
  mode?: ExamMode
  timezone?: string
}

/** The quota details of a `quota_exceeded` refusal (from `ApiError.data.quota`, or `data` itself), null when absent or malformed. */
export function quotaRefusalOf(data: unknown): QuotaRefusal | null {
  if (typeof data !== 'object' || data === null) return null
  const rec = data as Record<string, unknown>
  const q = (typeof rec.quota === 'object' && rec.quota !== null ? rec.quota : rec) as Record<string, unknown>
  return typeof q.resets_at === 'string' && typeof q.used === 'number' ? (q as unknown as QuotaRefusal) : null
}

/* ---------- Start / resume ---------- */

export interface StartAttemptBody {
  mode: StudentExamKind
  client_id: string
  /** Abandon the in-progress attempt of this exam and mode, then start a fresh one (the old one stays if the quota refuses). */
  restart?: boolean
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

/** Active-time signal for study time: 204, or 409 `attempt_closed` once the attempt ended. */
export const heartbeatAttempt = (id: string) => api.post<void>(`/api/v1/attempts/${seg(id)}/heartbeat`)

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

/** Estimated band of one skill of an attempt (a full mock has one per skill). */
export interface SkillBand {
  skill: ExamSkill
  raw_score: number
  raw_max: number
  band: number | null
}

export interface AttemptScore {
  raw_score: number
  raw_max: number
  percentage: number
  /** History only: estimated band (Listening/Reading, raw scaled to /40), a practice estimate; null for a full mock. */
  band?: number | null
  /** History only: one entry per skill. */
  bands?: SkillBand[]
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
  /** Estimated band (practice estimate, never official); null for a full mock (see `bands`) or when none applies. */
  band: number | null
  /** One estimated band per skill (both skills of a full mock). Absent in older responses. */
  bands?: SkillBand[]
  /** Null when the attempt's feedback mode is `none`. */
  review: StudentContent | null
  /** One entry per answered Writing task (Sprint 10); `[]` or absent without Writing. */
  writing?: WritingTask[]
  /** One entry per spoken question with audio (Sprint 11); `[]` or absent without Speaking. */
  speaking?: SpeakingResult[]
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
  /** Answered over total questions; only while the attempt is in progress. */
  progress: { answered: number; total: number } | null
}

export interface AttemptListParams extends QueryParams {
  status?: AttemptStatus | ''
  mode?: StudentExamKind | ''
  /** 1 = only attempts that already count for the monthly quota (>= 10% answered, or submitted). */
  counted?: 1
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

/* ---------- Writing evaluation (Sprint 10) ---------- */

/** Machine `reason` values of the Writing evaluation endpoints. */
export type WritingReason =
  | 'ai_consent_required'
  | 'ai_not_allowed_in_part_test'
  | 'ai_unavailable'
  | 'ai_user_limit_reached'
  | 'ai_capacity_reached'
  | 'evaluation_exists'
  | 'evaluation_verified'
  | 'nothing_to_retry'

export const WRITING_CRITERIA = ['task_response', 'coherence_cohesion', 'lexical_resource', 'grammatical_range'] as const
export type WritingCriterion = (typeof WRITING_CRITERIA)[number]
export type WritingCriteria = Record<WritingCriterion, number>

export type WritingStatus = 'NOT_REQUESTED' | 'PENDING' | 'PROCESSING' | 'FAILED' | 'ESTIMATED' | 'VERIFIED'
export type FeedbackLanguage = 'en' | 'vi'

export interface WritingEstimate {
  /** Always `ESTIMATE`. */
  label: 'ESTIMATE'
  status: string
  error_code: string | null
  message: string | null
  band: number | null
  criteria: WritingCriteria | null
  feedback: string | null
  feedback_language: FeedbackLanguage | null
  evaluated_at: string | null
}

export interface WritingVerified {
  /** Always `VERIFIED`. */
  label: 'VERIFIED'
  band: number
  criteria: WritingCriteria
  comment: string | null
  evaluated_at: string | null
}

export interface WritingTask {
  question_id: string
  task_type: QuestionType
  word_count: number
  min_words: number
  meets_min_words: boolean
  status: WritingStatus
  can_request: boolean
  can_retry: boolean
  unavailable_reason: 'attempt_not_finished' | 'ai_not_allowed_in_part_test' | 'ai_unavailable' | null
  estimate: WritingEstimate | null
  verified: WritingVerified | null
}

export interface AiConsent {
  version: string
  consented: boolean
  consented_at: string | null
  /** The AI providers that may receive the essay; the disclosure text already names the active one. */
  providers: { id: string; label: string }[]
  disclosure: { en: string; vi: string }
}

export interface AttemptWriting {
  consent: { required: boolean; version: string }
  tasks: WritingTask[]
}

export const getAiConsent = (signal?: AbortSignal) => api.get<{ data: AiConsent }>('/api/v1/ai-consent', { signal }).then((r) => r.data)

export const giveAiConsent = (version: string) => api.post<{ data: AiConsent }>('/api/v1/ai-consent', { version }).then((r) => r.data)

export const getAttemptWriting = (attemptId: string, signal?: AbortSignal) =>
  api.get<{ data: AttemptWriting }>(`/api/v1/attempts/${seg(attemptId)}/writing`, { signal }).then((r) => r.data)

const writingPath = (attemptId: string, questionId: string) => `/api/v1/attempts/${seg(attemptId)}/writing/${seg(questionId)}`

export const requestWritingEvaluation = (attemptId: string, questionId: string, feedbackLanguage: FeedbackLanguage) =>
  api.post<{ data: WritingTask }>(`${writingPath(attemptId, questionId)}/evaluation`, { feedback_language: feedbackLanguage }).then((r) => r.data)

export const retryWritingEvaluation = (attemptId: string, questionId: string, feedbackLanguage: FeedbackLanguage) =>
  api.post<{ data: WritingTask }>(`${writingPath(attemptId, questionId)}/evaluation/retry`, { feedback_language: feedbackLanguage }).then((r) => r.data)
