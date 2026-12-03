/** Browser adapter: ids that identify one open exam window to the server. */

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Array.from({ length: 4 }, () => Math.random().toString(16).slice(2, 10).padEnd(8, '0')).join('')
}

/**
 * A new window id (8..36 chars of `A-Za-z0-9-`). It lives in memory for as long as the player stays mounted and is
 * claimed with `resume`, which the player page always calls on mount. It is deliberately NOT stored: sessionStorage
 * is copied by "Duplicate tab", which would give two windows one id and defeat `attempt_taken_over`.
 */
export const newClientId = (): string => randomId().slice(0, 36)

/** A fresh `Idempotency-Key` for one start intent (8..100 chars of `A-Za-z0-9_.:-`). */
export const newIdempotencyKey = (): string => `exam-start-${randomId()}`
