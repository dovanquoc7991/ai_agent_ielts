/** Chip placement rules for matching and map labelling (drag or click). DOM-free so a mobile client can reuse it. */

/** Question id -> the option label placed in that gap ('' when empty). */
export type Placements = Record<string, string>

export interface Change {
  id: string
  value: string
}

/**
 * Answers that change when `label` is put into the gap of `questionId`. A chip that may be used once
 * (`reusable` false) leaves any other gap it was in, so placing it somewhere else moves it. A reusable chip stays
 * where it is. The gap's previous chip is simply replaced.
 */
export function placeChip(placements: Placements, questionId: string, label: string, reusable: boolean): Change[] {
  if (placements[questionId] === label) return []
  const changes: Change[] = []
  if (!reusable) {
    for (const [id, value] of Object.entries(placements)) {
      if (id !== questionId && value === label) changes.push({ id, value: '' })
    }
  }
  changes.push({ id: questionId, value: label })
  return changes
}

/** Returns the chip of a gap to the list. */
export const clearGap = (placements: Placements, questionId: string): Change[] =>
  placements[questionId] ? [{ id: questionId, value: '' }] : []

/** The question whose gap currently holds `label`, or null. */
export const gapHolding = (placements: Placements, label: string): string | null =>
  Object.entries(placements).find(([, value]) => value === label)?.[0] ?? null
