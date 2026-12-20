import { api, buildUrl, type QueryParams } from './client'
import { parseErrorEnvelope } from './errors'
import type { Paginated } from './types'

/** Typed calls for the Sprint 7 admin API (docs/api/API_CONTRACT.md "Admin API (Sprint 7)"). */

const A = '/api/v1/admin'
const seg = (v: string | number) => encodeURIComponent(String(v))

export type BankParams = QueryParams

/* ---------- Vocabulary ---------- */

export type ExamSkill = 'LISTENING' | 'READING' | 'WRITING' | 'SPEAKING'
export type ExamModule = 'ACADEMIC' | 'GENERAL_TRAINING' | 'BOTH'
export type ExamMode = 'FULL_MOCK' | 'SKILL_TEST' | 'PART_TEST'
export type ContentStatus = 'DRAFT' | 'READY' | 'ARCHIVED'
export type PublicationStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
export type MediaKind = 'AUDIO' | 'IMAGE' | 'DIAGRAM'
export type MediaStatus = 'UPLOADED' | 'READY' | 'REJECTED'
export type ScoringMode = 'ORDERED' | 'UNORDERED_SET'

export type QuestionType =
  | 'MULTIPLE_CHOICE_SINGLE'
  | 'MULTIPLE_CHOICE_MULTI'
  | 'SENTENCE_COMPLETION'
  | 'SUMMARY_COMPLETION'
  | 'NOTE_TABLE_FLOWCHART_COMPLETION'
  | 'SHORT_ANSWER'
  | 'TRUE_FALSE_NOT_GIVEN'
  | 'YES_NO_NOT_GIVEN'
  | 'MATCHING_HEADINGS'
  | 'MATCHING_INFORMATION'
  | 'MATCHING_FEATURES'
  | 'MATCHING_SENTENCE_ENDINGS'
  | 'DIAGRAM_LABEL_COMPLETION'
  | 'MATCHING'
  | 'PLAN_MAP_DIAGRAM_LABELLING'
  | 'FORM_COMPLETION'
  | 'WRITING_TASK_1_ACADEMIC'
  | 'WRITING_TASK_1_GENERAL'
  | 'WRITING_TASK_2'
  | 'SPEAKING_PART_1'
  | 'SPEAKING_PART_2'
  | 'SPEAKING_PART_3'

export interface LocalizedText {
  en?: string | null
  vi?: string | null
}

export interface PersonRef {
  id: number
  name: string
  email: string
}

/** Machine-readable `reason` values added in Sprint 7 (409 unless noted; 422 for publish_validation_failed). */
export type BankReason =
  | 'bank_item_frozen'
  | 'bank_item_in_use'
  | 'newer_revision_exists'
  | 'media_in_use'
  | 'version_immutable'
  | 'already_published'
  | 'draft_exists'
  | 'version_not_published'
  | 'exam_set_published'
  | 'exam_set_locked'
  | 'exam_set_archived'
  | 'publish_validation_failed'

/** Body-level wrapper returned by writes that may create a revision (201 + meta.revised). */
export interface RevisionMeta {
  revised?: boolean
  revised_from?: string
}

/* ---------- Media ---------- */

export interface AdminMedia {
  id: string
  kind: MediaKind
  status: MediaStatus
  mime_type: string
  size_bytes: number
  duration_ms: number | null
  width: number | null
  height: number | null
  sha256: string
  original_name: string
  alt_text: LocalizedText | null
  source: string | null
  original_content_confirmed_at: string | null
  original_content_confirmed_by?: PersonRef | null
  uploaded_by?: PersonRef | null
  file_url: string
  created_at: string
  updated_at: string
}

export interface MediaUploadBody {
  kind: MediaKind
  file: File
  source?: string
  confirm_original?: boolean
  alt_text?: LocalizedText
  duration_ms?: number
}

export interface MediaUpdateBody {
  source?: string | null
  alt_text?: LocalizedText
  confirm_original?: boolean
}

export const listAdminMedia = (params: BankParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminMedia>>(`${A}/media`, { query: params, signal })
export const getAdminMedia = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminMedia }>(`${A}/media/${seg(id)}`, { signal }).then((r) => r.data)
export const uploadAdminMedia = (body: MediaUploadBody) => {
  const form = new FormData()
  form.append('kind', body.kind)
  form.append('file', body.file)
  if (body.source) form.append('source', body.source)
  if (body.confirm_original !== undefined) form.append('confirm_original', body.confirm_original ? '1' : '0')
  if (body.alt_text?.en) form.append('alt_text[en]', body.alt_text.en)
  if (body.alt_text?.vi) form.append('alt_text[vi]', body.alt_text.vi)
  if (body.duration_ms !== undefined) form.append('duration_ms', String(body.duration_ms))
  return api.post<{ data: AdminMedia }>(`${A}/media`, form).then((r) => r.data)
}
export const updateAdminMedia = (id: string, body: MediaUpdateBody) =>
  api.patch<{ data: AdminMedia }>(`${A}/media/${seg(id)}`, body).then((r) => r.data)
export const deleteAdminMedia = (id: string) => api.delete<void>(`${A}/media/${seg(id)}`)

/**
 * Authorized stream of the stored bytes (admin cookie session, never a public URL). Returns a Blob the
 * caller turns into an object URL. Errors use the standard envelope.
 */
export async function getAdminMediaFile(id: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch(buildUrl(`${A}/media/${seg(id)}/file`), { credentials: 'include', signal })
  if (!response.ok) {
    let body: unknown
    try {
      body = await response.json()
    } catch {
      body = undefined
    }
    throw parseErrorEnvelope(response.status, body, response.headers)
  }
  return response.blob()
}

/* ---------- Passages ---------- */

export interface AdminPassage {
  id: string
  lineage_id: string
  revision: number
  skill: ExamSkill
  module: ExamModule
  title: string
  body: string | null
  audio?: AdminMedia | null
  transcript: string | null
  status: ContentStatus
  is_frozen: boolean
  frozen_at: string | null
  source: string | null
  original_content_confirmed_at: string | null
  groups_count?: number
  created_at: string
  updated_at: string
}

export interface PassageBody {
  skill?: 'READING' | 'LISTENING'
  module?: ExamModule
  title?: string
  body?: string | null
  audio_asset_id?: string | null
  transcript?: string | null
  status?: 'DRAFT' | 'READY'
  source?: string | null
  confirm_original?: boolean
}

export interface BankWrite<T> {
  data: T
  meta?: RevisionMeta
}

export const listAdminPassages = (params: BankParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminPassage>>(`${A}/passages`, { query: params, signal })
export const getAdminPassage = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminPassage }>(`${A}/passages/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminPassage = (body: PassageBody) => api.post<BankWrite<AdminPassage>>(`${A}/passages`, body)
export const updateAdminPassage = (id: string, body: PassageBody) =>
  api.patch<BankWrite<AdminPassage>>(`${A}/passages/${seg(id)}`, body)
export const deleteAdminPassage = (id: string) => api.delete<void>(`${A}/passages/${seg(id)}`)
export const archiveAdminPassage = (id: string) => api.post<BankWrite<AdminPassage>>(`${A}/passages/${seg(id)}/archive`)
export const restoreAdminPassage = (id: string) => api.post<BankWrite<AdminPassage>>(`${A}/passages/${seg(id)}/restore`)

/* ---------- Question groups ---------- */

export type JsonObject = Record<string, unknown>

export interface AdminAnswer {
  value: string
  is_primary: boolean
  position?: number
}

export interface AdminQuestion {
  id: string
  position: number
  marks: number
  slot_label: string | null
  payload: JsonObject | unknown[]
  answers: AdminAnswer[] | null
  explanation: LocalizedText | null
}

export interface AdminQuestionGroup {
  id: string
  lineage_id: string
  revision: number
  skill: ExamSkill
  module: ExamModule
  question_type: QuestionType
  passage_id?: string | null
  passage?: { id: string; title: string; revision: number } | null
  title: string
  instruction: string | null
  payload: JsonObject | unknown[]
  scoring_mode: ScoringMode
  status: ContentStatus
  is_frozen: boolean
  frozen_at: string | null
  source: string | null
  original_content_confirmed_at: string | null
  questions_count?: number
  questions?: AdminQuestion[]
  created_at: string
  updated_at: string
}

export interface GroupUsage {
  exam_set_id: string
  title: string
  version: number
  status: PublicationStatus
}

export interface QuestionBody {
  payload: JsonObject
  answers: { value: string; is_primary?: boolean }[]
  marks?: number
  slot_label?: string | null
  explanation?: LocalizedText
}

export interface QuestionGroupBody {
  skill: ExamSkill
  module: ExamModule
  question_type: QuestionType
  passage_id?: string | null
  title: string
  instruction: string
  payload: JsonObject
  status: 'DRAFT' | 'READY'
  source?: string | null
  confirm_original: boolean
  questions: QuestionBody[]
}

export interface GroupWrite {
  data: AdminQuestionGroup
  meta?: RevisionMeta & { usage?: GroupUsage[] }
}

export const listAdminQuestionGroups = (params: BankParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminQuestionGroup>>(`${A}/question-groups`, { query: params, signal })
export const getAdminQuestionGroup = (id: string, signal?: AbortSignal) =>
  api.get<GroupWrite>(`${A}/question-groups/${seg(id)}`, { signal })
export const createAdminQuestionGroup = (body: QuestionGroupBody) => api.post<GroupWrite>(`${A}/question-groups`, body)
export const updateAdminQuestionGroup = (id: string, body: QuestionGroupBody) =>
  api.put<GroupWrite>(`${A}/question-groups/${seg(id)}`, body)
export const deleteAdminQuestionGroup = (id: string) => api.delete<void>(`${A}/question-groups/${seg(id)}`)
export const archiveAdminQuestionGroup = (id: string) => api.post<GroupWrite>(`${A}/question-groups/${seg(id)}/archive`)
export const restoreAdminQuestionGroup = (id: string) => api.post<GroupWrite>(`${A}/question-groups/${seg(id)}/restore`)

/* ---------- Exam sets ---------- */

export interface VersionSummary {
  version: number
  status: PublicationStatus
  published_at: string | null
}

export interface AdminExamSet {
  id: string
  slug: string
  title: string
  kind: ExamMode
  skill: ExamSkill | null
  module: ExamModule
  status: PublicationStatus
  current_version?: VersionSummary | null
  versions?: VersionSummary[]
  /** Public cover art (ADR-018), null when none. */
  thumbnail_url?: string | null
  /** Release window (ADR-019); both null when the exam is not scheduled. */
  scheduled_start_at?: string | null
  scheduled_end_at?: string | null
  first_published_at?: string | null
  /** Only startable with an active bundle grant (ADR-023). */
  sale_only?: boolean
  created_at: string
  updated_at: string
}

export interface ExamSetBody {
  title?: string
  slug?: string
  kind?: ExamMode
  skill?: ExamSkill | null
  module?: ExamModule
  sale_only?: boolean
}

export const listAdminExamSets = (params: BankParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminExamSet>>(`${A}/exam-sets`, { query: params, signal })
export const getAdminExamSet = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminExamSet }>(`${A}/exam-sets/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminExamSet = (body: ExamSetBody) =>
  api.post<{ data: AdminExamSet }>(`${A}/exam-sets`, body).then((r) => r.data)
export const updateAdminExamSet = (id: string, body: ExamSetBody) =>
  api.patch<{ data: AdminExamSet }>(`${A}/exam-sets/${seg(id)}`, body).then((r) => r.data)
/** Cover image: multipart field `thumbnail`, PNG or JPEG up to 2 MB (re-encoded by the server). */
export const uploadExamSetThumbnail = (id: string, file: File) => {
  const form = new FormData()
  form.append('thumbnail', file)
  return api.post<{ data: AdminExamSet }>(`${A}/exam-sets/${seg(id)}/thumbnail`, form).then((r) => r.data)
}
export const removeExamSetThumbnail = (id: string) =>
  api.delete<{ data: AdminExamSet }>(`${A}/exam-sets/${seg(id)}/thumbnail`).then((r) => r?.data)
/** Sets or clears (both null) the release window of an exam set. */
export const setAdminExamSetSchedule = (id: string, body: { scheduled_start_at: string | null; scheduled_end_at: string | null }) =>
  api.put<{ data: AdminExamSet }>(`${A}/exam-sets/${seg(id)}/schedule`, body).then((r) => r.data)
export const deleteAdminExamSet = (id: string) => api.delete<void>(`${A}/exam-sets/${seg(id)}`)
export const archiveAdminExamSet = (id: string) => api.post<{ data: AdminExamSet }>(`${A}/exam-sets/${seg(id)}/archive`)
export const restoreAdminExamSet = (id: string) => api.post<{ data: AdminExamSet }>(`${A}/exam-sets/${seg(id)}/restore`)

/* ---------- Exam versions ---------- */

/** Per-mode or per-section configuration; every key is optional (omitted keys use the server defaults). */
export interface ExamConfig {
  timer?: { scope?: 'none' | 'attempt' | 'section' | 'part'; seconds?: number | null; enforced?: boolean; review_seconds?: number }
  navigation?: { order?: 'free' | 'forward_only'; return_to_previous_section?: boolean }
  feedback?: { mode?: 'immediate' | 'after_submit' | 'none'; explanations?: boolean }
  audio?: { replay?: boolean; pausable?: boolean }
  review?: { flagging?: boolean; highlight?: boolean; notes?: boolean }
  retry?: { allowed?: boolean }
  entitlement?: { cost?: number }
}

export type VersionConfig = Partial<Record<ExamMode, ExamConfig>>

export interface VersionGroupRef {
  id: string
  title: string
  skill: ExamSkill
  question_type: QuestionType
  revision: number
  status: ContentStatus
  is_frozen: boolean
  questions_count: number
}

export interface VersionPassageRef {
  id: string
  title: string
  skill: ExamSkill
  revision: number
  status: ContentStatus
}

export interface VersionItem {
  position: number
  number_start: number | null
  number_end: number | null
  group: VersionGroupRef
}

export interface VersionPart {
  position: number
  label: string
  instruction: string | null
  passage: VersionPassageRef | null
  items: VersionItem[]
}

export interface VersionSection {
  skill: ExamSkill
  position: number
  title: string
  config: ExamConfig | unknown[] | null
  parts: VersionPart[]
}

export interface AdminExamVersion {
  version: number
  status: PublicationStatus
  is_current?: boolean
  immutable: boolean
  allowed_modes: ExamMode[]
  config: VersionConfig | unknown[] | null
  notes: string | null
  published_at: string | null
  content_hash: string | null
  sections?: VersionSection[]
  created_at: string
  updated_at: string
}

export interface VersionBody {
  allowed_modes?: ExamMode[]
  config?: VersionConfig
  notes?: string | null
  sections?: {
    skill: ExamSkill
    title: string
    config?: ExamConfig
    parts: {
      label: string
      passage_id?: string | null
      instruction?: string | null
      items: { question_group_id: string }[]
    }[]
  }[]
}

export interface ValidationResult {
  valid: boolean
  issues: Record<string, string[]>
}

export interface StudentMediaRef {
  id: string
  kind: MediaKind
  mime_type: string
  duration_ms: number | null
  width: number | null
  height: number | null
  alt_text: LocalizedText | null
  admin_file_url?: string
}

export interface PreviewQuestion {
  id: string
  position: number
  marks: number
  slot_label: string | null
  payload: JsonObject | unknown[]
  key?: { answers: AdminAnswer[]; explanation: LocalizedText | null }
}

export interface PreviewGroup {
  id: string
  skill: ExamSkill
  question_type: QuestionType
  title: string
  instruction: string | null
  scoring_mode: ScoringMode
  payload: JsonObject | unknown[]
  passage_id: string | null
  questions: PreviewQuestion[]
}

export interface PreviewPassage {
  id: string
  skill: ExamSkill
  title: string
  body: string | null
  audio: StudentMediaRef | null
  transcript?: string | null
}

export interface ExamPreview {
  is_preview: true
  mode: ExamMode
  exam: {
    id: string
    title: string
    kind: ExamMode
    skill: ExamSkill | null
    module: ExamModule
    version: number
    version_status: PublicationStatus
    allowed_modes: ExamMode[]
  }
  config: ExamConfig | unknown[]
  sections: {
    skill: ExamSkill
    title: string
    position: number
    config: ExamConfig | unknown[]
    parts: {
      label: string
      position: number
      instruction: string | null
      passage: PreviewPassage | null
      items: { position: number; number_start: number | null; number_end: number | null; group: PreviewGroup }[]
    }[]
  }[]
}

const V = (setId: string, version: number) => `${A}/exam-sets/${seg(setId)}/versions/${seg(version)}`

export const createAdminExamVersion = (setId: string) =>
  api.post<{ data: AdminExamVersion }>(`${A}/exam-sets/${seg(setId)}/versions`).then((r) => r.data)
export const getAdminExamVersion = (setId: string, version: number, signal?: AbortSignal) =>
  api.get<{ data: AdminExamVersion }>(V(setId, version), { signal }).then((r) => r.data)
export const updateAdminExamVersion = (setId: string, version: number, body: VersionBody) =>
  api.patch<{ data: AdminExamVersion }>(V(setId, version), body).then((r) => r.data)
export const deleteAdminExamVersion = (setId: string, version: number) => api.delete<void>(V(setId, version))
export const validateAdminExamVersion = (setId: string, version: number, signal?: AbortSignal) =>
  api.get<{ data: ValidationResult }>(`${V(setId, version)}/validate`, { signal }).then((r) => r.data)
export const publishAdminExamVersion = (setId: string, version: number) =>
  api.post<{ data: AdminExamVersion }>(`${V(setId, version)}/publish`).then((r) => r.data)
export const archiveAdminExamVersion = (setId: string, version: number) =>
  api.post<{ data: AdminExamVersion }>(`${V(setId, version)}/archive`).then((r) => r.data)
export const previewAdminExamVersion = (
  setId: string,
  version: number,
  params: { mode?: ExamMode; include_keys?: boolean },
  signal?: AbortSignal,
) => api.get<{ data: ExamPreview }>(`${V(setId, version)}/preview`, { query: params, signal }).then((r) => r.data)
