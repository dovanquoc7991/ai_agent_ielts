import type { StudentQuestion } from '../../../api'
import type { PartView } from './content'

/** DOM id of the host element a heading slot is placed in, above its paragraph in the passage. */
export const headingSlotId = (questionId: string) => `xp-slot-${questionId}`

/**
 * The paragraph letter a matching-headings question is about: the optional `payload.paragraph`, else the letter in a
 * prompt such as "Paragraph B". Null when neither says (the question is then answered in the questions pane only).
 */
export function paragraphLetter(q: StudentQuestion): string | null {
  const p = typeof q.payload === 'object' && q.payload !== null && !Array.isArray(q.payload) ? (q.payload as Record<string, unknown>) : {}
  const direct = typeof p.paragraph === 'string' ? p.paragraph.trim().toUpperCase() : ''
  if (/^[A-Z]$/.test(direct)) return direct
  const fromPrompt = typeof p.prompt === 'string' ? /Paragraph\s+([A-Z])\b/i.exec(p.prompt) : null
  return fromPrompt ? fromPrompt[1].toUpperCase() : null
}

/** Paragraph letter to question id of the matching-headings questions of a part (the first question wins a letter). */
export function headingSlots(part: PartView): Map<string, string> {
  const slots = new Map<string, string>()
  for (const item of part.items) {
    if (item.group.question_type !== 'MATCHING_HEADINGS') continue
    for (const q of item.group.questions) {
      const letter = paragraphLetter(q)
      if (letter !== null && !slots.has(letter)) slots.set(letter, q.id)
    }
  }
  return slots
}
