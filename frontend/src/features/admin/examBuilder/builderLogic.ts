import type { ExamPart } from '../../../api'
import type { MessageKey } from '../../../i18n/types'

/** Pure helpers of the part builder and the full-test composer (no DOM). */

export interface Paragraph {
  uid: string
  text: string
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * One `<p>` per non-empty paragraph. The text is escaped here, so nothing typed can become markup;
 * the server still sanitises the body (passage HTML subset) on save.
 */
export function paragraphsToHtml(paragraphs: readonly Paragraph[]): string {
  return paragraphs
    .map((p) => p.text.trim())
    .filter((text) => text !== '')
    .map((text) => `<p>${escapeHtml(text).replace(/\r?\n/g, '<br>')}</p>`)
    .join('')
}

export const PART_NUMBERS: Record<'READING' | 'LISTENING', number[]> = { READING: [1, 2, 3], LISTENING: [1, 2, 3, 4] }

/** Why a part cannot be picked (the list endpoint only returns `composable: false`). */
export function notComposableKey(part: ExamPart): MessageKey {
  if (part.status === 'DRAFT') return 'examBuilder.compose.notComposable.draft'
  if (part.status === 'ARCHIVED') return 'examBuilder.compose.notComposable.archived'
  if (part.part_number === null) return 'examBuilder.compose.notComposable.label'
  return 'examBuilder.compose.notComposable.unpublished'
}

/** 422 `reason` values of the compose endpoint, all translated under `examBuilder.compose.reasons`. */
export const COMPOSE_REASON_KEY: Record<string, MessageKey> = {
  part_number_invalid: 'examBuilder.compose.reasons.part_number_invalid',
  part_number_duplicate: 'examBuilder.compose.reasons.part_number_duplicate',
  part_number_missing: 'examBuilder.compose.reasons.part_number_missing',
  part_not_found: 'examBuilder.compose.reasons.part_not_found',
  part_skill_mismatch: 'examBuilder.compose.reasons.part_skill_mismatch',
  part_not_single: 'examBuilder.compose.reasons.part_not_single',
  part_number_mismatch: 'examBuilder.compose.reasons.part_number_mismatch',
  part_module_mismatch: 'examBuilder.compose.reasons.part_module_mismatch',
  audio_invalid: 'examBuilder.compose.reasons.audio_invalid',
  part_not_composable: 'examBuilder.compose.reasons.part_not_composable',
  media_in_use: 'examBuilder.compose.reasons.media_in_use',
}
