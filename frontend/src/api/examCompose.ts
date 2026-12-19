import { api, type QueryParams } from './client'
import type { AdminExamSet, ExamModule, ExamSkill, PublicationStatus } from './questionBank'
import type { Paginated } from './types'

/** Typed calls for "Admin: exam parts and full-test compose" (docs/api/API_CONTRACT.md). */

const A = '/api/v1/admin'

export interface ExamPart {
  exam_set_id: string
  title: string
  skill: ExamSkill
  module: ExamModule
  status: PublicationStatus
  version: number | null
  part_number: number | null
  label: string | null
  passage: { id: string; title: string; has_audio: boolean; duration_ms: number | null } | null
  groups_count: number
  /** False when the set is not published or the label has no trailing number. */
  composable: boolean
}

export interface ComposeBody {
  title: string
  skill: 'READING' | 'LISTENING'
  module?: ExamModule
  parts: { part_number: number; exam_set_id: string }[]
  audio?: { mode: 'PARTS' } | { mode: 'FULL'; asset_id: string }
}

/** `reason` values of the 422 answers of `POST /admin/exam-sets/compose`. */
export const COMPOSE_REASONS = [
  'part_number_invalid',
  'part_number_duplicate',
  'part_number_missing',
  'part_not_found',
  'part_skill_mismatch',
  'part_not_single',
  'part_number_mismatch',
  'part_module_mismatch',
  'audio_invalid',
] as const

export const listAdminExamParts = (params: QueryParams, signal?: AbortSignal) =>
  api.get<Paginated<ExamPart>>(`${A}/exam-parts`, { query: params, signal })

export const composeAdminExamSet = (body: ComposeBody) =>
  api.post<{ data: AdminExamSet }>(`${A}/exam-sets/compose`, body).then((r) => r.data)
