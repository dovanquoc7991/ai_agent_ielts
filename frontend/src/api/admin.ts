import { api, type QueryParams } from './client'
import type { UserRole } from './auth'
import type { WritingCriteria } from './exams'
import type { QuestionType } from './questionBank'
import type { RecordingPlayback, RecordingStatus, SpeakingCriteria } from './speaking'
import type { PaginationMeta, Paginated } from './types'

const A = '/api/v1/admin'
const seg = (v: string | number) => encodeURIComponent(String(v))

export type AdminParams = QueryParams

export type OverviewRange = 'today' | '7d' | '30d' | '90d' | 'all'

export interface AdminOverview {
  range: OverviewRange
  from: string | null
  to: string
  users: { total: number; new_in_range: number }
}

export const getAdminOverview = (range: OverviewRange, signal?: AbortSignal) =>
  api.get<{ data: AdminOverview }>(`${A}/overview`, { query: { range }, signal }).then((r) => r.data)

export type UserStatus = 'ACTIVE' | 'SUSPENDED'

export interface AdminUser {
  id: number
  name: string
  email: string
  phone: string | null
  role: UserRole
  status: UserStatus
  email_verified: boolean
  last_login_at: string | null
  created_at: string
  is_self?: boolean
}

export const listAdminUsers = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminUser>>(`${A}/users`, { query: params, signal })
export const getAdminUser = (id: number | string, signal?: AbortSignal) =>
  api.get<{ data: AdminUser }>(`${A}/users/${seg(id)}`, { signal }).then((r) => r.data)
export const setUserStatus = (id: number, body: { status: UserStatus; reason?: string }) =>
  api.patch<{ data: AdminUser }>(`${A}/users/${seg(id)}/status`, body)
export const setUserRole = (id: number, body: { role: UserRole; current_password: string }) =>
  api.patch<{ data: AdminUser }>(`${A}/users/${seg(id)}/role`, body)

export interface AdminSetting {
  key: string
  group: string
  value: unknown
  is_public: boolean
  type: string
  editable: boolean
  updated_at: string | null
}

export interface AdminSettingsResponse {
  data: AdminSetting[]
  meta: { logo_url: string | null }
}

export const getAdminSettings = (signal?: AbortSignal) => api.get<AdminSettingsResponse>(`${A}/settings`, { signal })
export const patchAdminSettings = (settings: Record<string, unknown>) =>
  api.patch<{ data: { changed: string[] } }>(`${A}/settings`, { settings })
export const uploadLogo = (file: File) => {
  const form = new FormData()
  form.append('logo', file)
  return api.post<{ data: { logo_path: string; logo_url: string } }>(`${A}/settings/logo`, form)
}
export const removeLogo = () => api.delete<void>(`${A}/settings/logo`)

export type AdminFaqScope = 'home' | 'packages'

export interface AdminFaq {
  id: number
  question: string
  answer: string
  scope: AdminFaqScope
  sort_order: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface AdminFaqBody {
  question?: string
  answer?: string
  scope?: AdminFaqScope
  is_active?: boolean
}

export async function listAdminFaqs(params: AdminParams, signal?: AbortSignal): Promise<{ data: AdminFaq[] }> {
  const get = (page: number) => api.get<Paginated<AdminFaq>>(`${A}/faqs`, { query: { ...params, per_page: 50, page }, signal })
  const first = await get(1)
  const data = [...first.data]
  for (let page = 2; page <= (first.meta?.last_page ?? 1); page++) data.push(...(await get(page)).data)
  return { data }
}
export const createAdminFaq = (body: AdminFaqBody) => api.post<{ data: AdminFaq }>(`${A}/faqs`, body)
export const updateAdminFaq = (id: number, body: AdminFaqBody) => api.patch<{ data: AdminFaq }>(`${A}/faqs/${seg(id)}`, body)
export const deleteAdminFaq = (id: number) => api.delete<void>(`${A}/faqs/${id}`)
export const reorderAdminFaqs = (ids: number[], scope?: AdminFaqScope) =>
  api.post<unknown>(`${A}/faqs/reorder`, scope ? { ids, scope } : { ids })

export type MessageStatus = 'NEW' | 'READ' | 'REPLIED' | 'SPAM'

export interface AdminMessage {
  id: number
  name: string
  email: string
  subject: string | null
  message: string
  status: MessageStatus
  handled: boolean
  user: { id: number; name: string } | null
  ip_address: string | null
  created_at: string
  updated_at: string
}

export const listAdminMessages = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminMessage>>(`${A}/contact-messages`, { query: params, signal })
export const setMessageStatus = (id: number, status: MessageStatus) =>
  api.patch<{ data: AdminMessage }>(`${A}/contact-messages/${seg(id)}`, { status })

export interface AdminAuditLog {
  id: number
  action: string
  actor: { id: number; name: string; email: string } | null
  actor_role: string | null
  subject: { type: string | null; id: string | number | null }
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  ip_address: string | null
  user_agent: string | null
  request_id: string | null
  created_at: string
}

export const listAuditLogs = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminAuditLog>>(`${A}/audit-logs`, { query: params, signal })

export type AdminScheduleType = 'EXAM' | 'COURSE' | 'EVENT'

export interface AdminScheduleRow {
  type: AdminScheduleType
  id: string
  title: string
  starts_at: string | null
  ends_at: string | null
  status: string
  extra: { skill?: string | null; kind?: string; sessions_count?: number; enrolled_count?: number }
}

export type AdminEventStatus = 'ACTIVE' | 'CANCELLED'

export interface AdminEvent {
  id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  all_day: boolean
  status: AdminEventStatus
  created_at: string
  updated_at: string
}

export interface AdminEventBody {
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  all_day: boolean
  status: AdminEventStatus
}

export type AdminCourseStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'

export interface AdminCourseSession {
  id: number
  title: string
  starts_at: string
  ends_at: string
}

export interface AdminCourse {
  id: string
  title: string
  description: string | null
  status: AdminCourseStatus
  enrolled_count: number
  sessions_count: number
  sessions: AdminCourseSession[]
  created_at: string
  updated_at: string
}

export interface AdminCourseBody {
  title: string
  description: string | null
  status: AdminCourseStatus
  sessions: { id?: number; title: string; starts_at: string; ends_at: string }[]
}

export const listAdminSchedule = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminScheduleRow>>(`${A}/schedule`, { query: params, signal })
export const getAdminEvent = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminEvent }>(`${A}/events/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminEvent = (body: AdminEventBody) => api.post<{ data: AdminEvent }>(`${A}/events`, body).then((r) => r.data)
export const updateAdminEvent = (id: string, body: AdminEventBody) =>
  api.patch<{ data: AdminEvent }>(`${A}/events/${seg(id)}`, body).then((r) => r.data)
export const deleteAdminEvent = (id: string) => api.delete<void>(`${A}/events/${id}`)
export const getAdminCourse = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminCourse }>(`${A}/courses/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminCourse = (body: AdminCourseBody) =>
  api.post<{ data: AdminCourse }>(`${A}/courses`, body).then((r) => r.data)
export const updateAdminCourse = (id: string, body: AdminCourseBody) =>
  api.patch<{ data: AdminCourse }>(`${A}/courses/${seg(id)}`, body).then((r) => r.data)
export const deleteAdminCourse = (id: string) => api.delete<void>(`${A}/courses/${id}`)

/* ---------- Writing evaluation (Sprint 10, ADMIN only) ---------- */

export type WritingQueueFilter = 'pending' | 'failed' | 'ai_done' | 'verified'

export interface AdminWritingQueueRow {
  id: string
  source: 'AI' | 'EXAMINER'
  status: string
  evaluation_status: string | null
  error_code: string | null
  band: number | null
  attempt_id: string
  exam_title: string
  mode: string
  student: { id: number; name: string }
  task_type: QuestionType
  word_count: number
  submitted_at: string | null
  created_at: string
  evaluated_at: string | null
}

export interface AdminWritingRecord {
  id: string
  source: 'AI' | 'EXAMINER'
  status: string
  evaluation_status: string | null
  error_code: string | null
  band: number | null
  criteria: WritingCriteria | null
  feedback: string | null
  feedback_language: string | null
  rubric_version: string | null
  provider: string | null
  model: string | null
  evaluator: string | null
  examiner_comments: string | null
  created_at: string
  evaluated_at: string | null
}

export interface AdminWritingSubmission {
  submission_id: string
  attempt_id: string
  mode: string
  exam: { title: string }
  student: { id: number; name: string }
  task: { question_id: string; task_type: QuestionType; prompt: string | null; image_asset_id: string | null; min_words: number }
  essay: string
  word_count: number
  submitted_at: string | null
  records: AdminWritingRecord[]
}

export interface WritingScoreBody {
  criteria: WritingCriteria
  comment?: string
}

export const listWritingQueue = (params: AdminParams, signal?: AbortSignal) =>
  api.get<{ data: AdminWritingQueueRow[]; meta: PaginationMeta & { filter: WritingQueueFilter } }>(`${A}/writing/queue`, { query: params, signal })

export const getWritingSubmission = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminWritingSubmission }>(`${A}/writing/submissions/${seg(id)}`, { signal }).then((r) => r.data)

export const scoreWritingSubmission = (id: string, body: WritingScoreBody) =>
  api.post<{ data: { id: string; status: 'VERIFIED'; band: number; criteria: WritingCriteria } }>(`${A}/writing/submissions/${seg(id)}/score`, body).then((r) => r.data)

/* ---------- Speaking evaluation (Sprint 11, ADMIN only) ---------- */

export type SpeakingQueueFilter = 'pending' | 'failed' | 'verified'

export interface AdminSpeakingQueueRow {
  id: string
  status: string
  band: number | null
  attempt_id: string
  exam_title: string
  mode: string
  student: { id: number; name: string }
  question_type: QuestionType
  part: number
  recording_status: RecordingStatus | null
  duration_ms: number | null
  submitted_at: string | null
  created_at: string
  evaluated_at: string | null
}

export interface AdminSpeakingTake {
  id: string
  take_no: number
  status: RecordingStatus
  mime_type: string
  duration_ms: number | null
  size_bytes: number | null
  failure_code: string | null
  can_play: boolean
  evaluated: boolean
  retain_until: string | null
  deleted_at: string | null
  deleted_reason: string | null
  created_at: string
}

export interface AdminSpeakingRecord {
  id: string
  source: 'AI' | 'EXAMINER'
  status: string
  band: number | null
  criteria: SpeakingCriteria | null
  examiner_comments: string | null
  evaluator: string | null
  rubric_version: string | null
  created_at: string
  evaluated_at: string | null
}

export interface AdminSpeakingSubmission {
  submission_id: string
  attempt_id: string
  mode: string
  exam: { title: string }
  student: { id: number; name: string }
  task: { question_id: string; question_type: QuestionType; part: number; topic: string | null; prompt: string | null; bullets: string[] | null }
  recording: AdminSpeakingTake | null
  takes: AdminSpeakingTake[]
  submitted_at: string | null
  records: AdminSpeakingRecord[]
}

export interface SpeakingScoreBody {
  criteria: SpeakingCriteria
  comment?: string
}

export const listSpeakingQueue = (params: AdminParams, signal?: AbortSignal) =>
  api.get<{ data: AdminSpeakingQueueRow[]; meta: PaginationMeta & { filter: SpeakingQueueFilter } }>(`${A}/speaking/queue`, { query: params, signal })

export const getSpeakingSubmission = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminSpeakingSubmission }>(`${A}/speaking/submissions/${seg(id)}`, { signal }).then((r) => r.data)

export const scoreSpeakingSubmission = (id: string, body: SpeakingScoreBody) =>
  api.post<{ data: { id: string; status: 'VERIFIED'; band: number; criteria: SpeakingCriteria } }>(`${A}/speaking/submissions/${seg(id)}/score`, body).then((r) => r.data)

/** A signed URL valid for about 90 seconds; every grant is audited server-side. */
export const getAdminRecordingPlayback = (id: string, signal?: AbortSignal) =>
  api.get<{ data: RecordingPlayback }>(`${A}/recordings/${seg(id)}/playback`, { signal }).then((r) => r.data)

/** Purges the audio of one take (metadata is kept). */
export const purgeRecording = (id: string) =>
  api.delete<{ data: { id: string; status: 'DELETED'; deleted_at: string } }>(`${A}/recordings/${seg(id)}`).then((r) => r.data)

/* ---------- AI settings (ADMIN only; provider API keys are write-only) ---------- */

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'openai_compatible'
/** `fake` (canned result) is offered only outside production. */
export type AiProvider = AiProviderId | 'fake'

export type AiNumberField = 'monthly_user_limit' | 'monthly_global_cap' | 'rate_per_minute'

export interface AiModelOption {
  id: string
  label: string
  note: string
}

export interface AiProviderInfo {
  id: AiProviderId
  label: string
  /** Saved keys, tried in order; the key itself is never returned. */
  keys: { id: string; masked: string }[]
  key_count: number
  /** Where the keys in use come from. Environment keys count in key_count but cannot be removed. */
  source: 'website' | 'environment' | 'none'
  /** Effective saved model (else the default). */
  model: string
  /** Catalog of selectable models; empty for a custom provider. */
  models: AiModelOption[]
  /** Only `openai_compatible` (null when unset). */
  base_url: string | null
  /** True = free-text model and base URL. */
  custom_model: boolean
}

export interface AdminAiSettings {
  enabled: boolean
  active_provider: AiProvider
  providers: AiProviderInfo[]
  monthly_user_limit: number
  monthly_global_cap: number
  rate_per_minute: number
}

export interface AiProviderUpdate {
  model?: string
  base_url?: string
}

/** Partial update: only sent fields change. */
export interface AiSettingsUpdate extends Partial<Record<AiNumberField, number>> {
  enabled?: boolean
  active_provider?: AiProvider
  providers?: Partial<Record<AiProviderId, AiProviderUpdate>>
}

export type AiTestErrorCode =
  | 'provider_not_configured'
  | 'provider_timeout'
  | 'provider_rate_limited'
  | 'provider_unavailable'
  | 'provider_rejected'
  | 'provider_blocked'
  | 'invalid_output'
  | 'provider_connection_failed'
  | 'provider_model_not_found'
  | 'provider_error'

/** Vendor diagnostics of a failed provider call; null when it succeeded or no call was made. Parts may be null. */
export interface AiErrorDetail {
  http_status: number | null
  vendor_code: string | null
  message: string | null
  keys_tried: number
}

export interface AiTestBody {
  provider?: AiProvider
  model?: string
  prompt: string
}

export interface AiTestResult {
  ok: boolean
  provider: string
  model: string
  response_text: string | null
  error_code: AiTestErrorCode | null
  detail?: AiErrorDetail | null
  latency_ms: number
}

/** Live model list of a provider (needs its saved key); `catalog` = the provider call failed and the built-in list is returned. */
export interface AiModelsResult {
  provider: string
  source: 'provider' | 'catalog'
  models: { id: string; label: string }[]
  error_code: AiTestErrorCode | null
  detail?: AiErrorDetail | null
}

export const getAiSettings =(signal?: AbortSignal) => api.get<{ data: AdminAiSettings }>(`${A}/ai-settings`, { signal }).then((r) => r.data)

export const updateAiSettings = (body: AiSettingsUpdate) => api.put<{ data: AdminAiSettings }>(`${A}/ai-settings`, body).then((r) => r.data)

/** Free-text playground: uses the SAVED key (and base URL) of the provider; the model need not be saved. */
export const testAiSettings = (body: AiTestBody) => api.post<{ data: AiTestResult }>(`${A}/ai-settings/test`, body).then((r) => r.data)

/** Adds a key to a provider (duplicates are ignored); returns the settings. */
export const addAiKey = (provider: AiProviderId, key: string) => api.post<{ data: AdminAiSettings }>(`${A}/ai-settings/providers/${provider}/keys`, { key }).then((r) => r.data)

export const removeAiKey = (provider: AiProviderId, id: string) => api.delete<{ data: AdminAiSettings }>(`${A}/ai-settings/providers/${provider}/keys/${encodeURIComponent(id)}`).then((r) => r.data)

export const listAiModels = (body: { provider?: AiProvider }) => api.post<{ data: AiModelsResult }>(`${A}/ai-settings/models`, body).then((r) => r.data)
