import { api } from './client'
import type { ExamModule, ExamSkill, JsonObject, QuestionType } from './questionBank'

/** Typed calls for "Admin: exam import" (docs/api/API_CONTRACT.md, design docs/architecture/EXAM_IMPORT.md). */

const A = '/api/v1/admin'

export type ImportSeverity = 'ERROR' | 'WARNING' | 'INFO'

export interface ImportIssue {
  severity: ImportSeverity
  code: string
  path?: string
  params?: Record<string, string | number>
  /** English text from the server; the UI translates by `code`. */
  message?: string
}

export interface DraftGroup {
  index: number
  source_type: string
  skipped: boolean
  detected_type: QuestionType | null
  question_type: QuestionType | null
  alternatives: QuestionType[]
  title: string
  instruction: string | null
  payload: JsonObject
  questions: { payload: JsonObject; answers: { value: string; is_primary?: boolean }[] }[]
  reference_numbers: { first: number; last: number } | null
}

export interface DraftPart {
  index: number
  importable: boolean
  part_number: number
  passage: {
    title: string
    body: string | null
    transcript: string | null
    audio_asset_id: string | null
    explanation_html?: string | null
  }
  groups: DraftGroup[]
  source: string
  duplicate: { passage_id: string; title: string } | null
  issues: ImportIssue[]
}

export interface ImportDraft {
  skill: ExamSkill
  module: ExamModule
  parts: DraftPart[]
  issues: ImportIssue[]
}

export interface ClientWarning {
  code: string
  path?: string
  message?: string
}

export interface ConvertBody {
  skill: ExamSkill
  module: ExamModule
  /** Reference-format parts (the browser unwraps single object / array / {tests}). */
  parts: unknown[]
  type_overrides?: Record<string, QuestionType>
  client_warnings?: ClientWarning[]
}

export type ImportTarget =
  | { mode: 'bank' }
  | { mode: 'new_set'; title?: string }
  | { mode: 'existing_version'; set_id: string; version: number }

export interface CommitBody {
  skill: ExamSkill
  module: ExamModule
  confirm_original: true
  dry_run?: boolean
  allow_duplicate?: boolean
  /** Groups become READY in the same transaction (backend, in progress). */
  mark_ready?: true
  target: ImportTarget
  parts: {
    part_number: number
    passage: {
      title: string
      body?: string | null
      transcript?: string | null
      audio_asset_id?: string | null
      /** Whole-part answer explanation (sanitised HTML, stored on the passage). */
      explanation_html?: string | null
    }
    groups: {
      question_type: QuestionType
      title: string
      instruction?: string | null
      payload: JsonObject
      questions: DraftGroup['questions']
    }[]
  }[]
}

export interface ImportResult {
  dry_run: boolean
  created: { passages: number; groups: number; questions: number }
  passages: { id: string; part_number: number; title: string; group_ids: string[] }[]
  exam_set: { id: string; slug: string; title: string; version: number } | null
}

export const convertExamImport = (body: ConvertBody, signal?: AbortSignal) =>
  api.post<{ data: ImportDraft }>(`${A}/exam-imports/convert`, body, { signal }).then((r) => r.data)

export const commitExamImport = (body: CommitBody) => api.post<{ data: ImportResult }>(`${A}/exam-imports`, body).then((r) => r.data)
