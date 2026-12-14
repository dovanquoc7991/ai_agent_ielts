/**
 * The repeat rule of the practice pages, for spelling: a wrong item comes back a few items later, up to three attempts in
 * all (the same numbers as the deck practice). Pure TypeScript, no React or DOM. Only the first attempt is scored by the
 * server; the repeats are practice, and the item stays in the learner's mistakes to review.
 */

/** A wrong item comes back after this many other items. */
export const REQUEUE_GAP = 3
/** Attempts per item in a round, the first one included. */
export const MAX_ATTEMPTS = 3

export interface RetryEntry {
  position: number
  /** Which attempt this will be (1 = the first repeat). */
  retry: number
  /** Items still to be shown before it is due. */
  wait: number
}

/** The item was answered wrong on attempt `retry` (0 = the scored first try): queue the next attempt, or none when out of attempts. */
export function requeue(queue: RetryEntry[], position: number, retry: number): RetryEntry[] {
  return retry < MAX_ATTEMPTS - 1 ? [...queue, { position, retry: retry + 1, wait: REQUEUE_GAP }] : queue
}

/** One item has been shown and left: everything waiting is one step closer. */
export const tick = (queue: RetryEntry[]): RetryEntry[] => queue.map((e) => ({ ...e, wait: Math.max(0, e.wait - 1) }))

/** The entry to show next: one that is due, or the first one once no scored item is left. */
export function nextDue(queue: RetryEntry[], mainLeft: boolean): RetryEntry | null {
  return queue.find((e) => e.wait === 0) ?? (mainLeft ? null : (queue[0] ?? null))
}
