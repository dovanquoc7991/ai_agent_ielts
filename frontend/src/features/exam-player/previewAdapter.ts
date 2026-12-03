import type { ReactNode } from 'react'
import type { AttemptConfig, ExamPreview, StudentAttempt, StudentContent, StudentMedia } from '../../api'
import type { MediaGrants } from './mediaContext'
import type { ExamSession } from './useExamSession'

/**
 * Admin preview as student: the admin preview payload (student-safe groups, plus keys on request) is mapped to the
 * shape of a running attempt, so the real player components render it. Pure functions: no DOM, no requests.
 */

/** How the player behaves in a preview (see `ExamPlayer`). */
export interface PreviewMode {
  /** Where the media comes from (the admin file endpoint, never an attempt grant). */
  grants: MediaGrants
  /** Where "leave" goes. */
  exitTo: string
  /** The notice area above the questions: the preview banner and the answer keys. */
  banner: (session: ExamSession) => ReactNode
}

export interface QuestionKey {
  answers: string[]
  explanation: string
}

const media = (m: NonNullable<ExamPreview['sections'][number]['parts'][number]['passage']>['audio']): StudentMedia | null =>
  m === null
    ? null
    : { id: m.id, kind: m.kind, mime_type: m.mime_type, duration_ms: m.duration_ms, width: m.width, height: m.height, alt_text: m.alt_text }

/**
 * The preview as an IN_PROGRESS attempt with no answers and no deadline. Question numbers come from the item range
 * the preview already computes (`number_start`, one number per question, as at publish); a group without a range
 * (Writing, Speaking) stays unnumbered. Keys, explanations and transcripts never cross over.
 */
export function toPreviewAttempt(preview: ExamPreview, now: Date = new Date()): StudentAttempt {
  const content: StudentContent = {
    sections: preview.sections.map((section) => ({
      title: section.title,
      skill: section.skill,
      position: section.position,
      parts: section.parts.map((part) => ({
        label: part.label,
        position: part.position,
        instruction: part.instruction,
        passage: part.passage && {
          id: part.passage.id,
          skill: part.passage.skill,
          title: part.passage.title,
          body: part.passage.body,
          audio: media(part.passage.audio),
        },
        items: part.items.map((item) => ({
          position: item.position,
          number_start: item.number_start,
          number_end: item.number_end,
          group: {
            id: item.group.id,
            skill: item.group.skill,
            question_type: item.group.question_type,
            title: item.group.title,
            instruction: item.group.instruction,
            scoring_mode: item.group.scoring_mode,
            payload: item.group.payload,
            passage_id: item.group.passage_id,
            questions: item.group.questions.map((q, i) => ({
              id: q.id,
              position: q.position,
              marks: q.marks,
              slot_label: q.slot_label,
              payload: q.payload,
              number: item.number_start === null ? null : item.number_start + i,
            })),
          },
        })),
      })),
    })),
  }
  return {
    id: 'preview',
    mode: preview.mode,
    status: 'IN_PROGRESS',
    result_status: 'PENDING',
    exam: { id: preview.exam.id, slug: '', title: preview.exam.title, kind: preview.exam.kind, skill: preview.exam.skill, module: preview.exam.module, version: preview.exam.version },
    // The resolved mode configuration (a PHP empty object arrives as `[]`).
    config: (Array.isArray(preview.config) ? {} : preview.config) as AttemptConfig,
    started_at: now.toISOString(),
    deadline_at: null,
    submitted_at: null,
    expired_at: null,
    server_now: now.toISOString(),
    last_position: null,
    answers: [],
    content,
  }
}

/** Answer key and explanation per question id (present only when the preview was loaded with keys). */
export function previewKeys(preview: ExamPreview): Map<string, QuestionKey> {
  const keys = new Map<string, QuestionKey>()
  for (const section of preview.sections) {
    for (const part of section.parts) {
      for (const item of part.items) {
        for (const q of item.group.questions) {
          if (q.key) keys.set(q.id, { answers: q.key.answers.map((a) => a.value), explanation: q.key.explanation?.en || q.key.explanation?.vi || '' })
        }
      }
    }
  }
  return keys
}
