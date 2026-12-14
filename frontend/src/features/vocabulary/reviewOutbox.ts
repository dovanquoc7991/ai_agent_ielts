import { isApiError, REVIEW_BATCH_MAX, type ReviewEvent, type ReviewEventResult, type ReviewRating } from '../../api'

/** VT-2 review outbox: events that were rated but not yet confirmed by the server. Plain TypeScript, storage is injected. */

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const OUTBOX_KEY = 'vocab.review.outbox.v1'
const MAX_STORED = 500

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** A ULID (26 chars Crockford base32: 48-bit time + 80 random bits), as the API requires for `client_event_id`. */
export function newUlid(now: number = Date.now(), random: () => number = Math.random): string {
  let time = ''
  let t = Math.floor(now)
  for (let i = 0; i < 10; i++) {
    time = CROCKFORD[t % 32] + time
    t = Math.floor(t / 32)
  }
  let rand = ''
  for (let i = 0; i < 16; i++) rand += CROCKFORD[Math.min(31, Math.floor(random() * 32))]
  return time + rand
}

/** Browser random source when available, else Math.random. */
export function secureRandom(): number {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
  if (c && typeof c.getRandomValues === 'function') return c.getRandomValues(new Uint32Array(1))[0] / 4294967296
  return Math.random()
}

const RATINGS: readonly string[] = ['AGAIN', 'HARD', 'GOOD', 'EASY']

function isEvent(v: unknown): v is ReviewEvent {
  if (typeof v !== 'object' || v === null) return false
  const e = v as Record<string, unknown>
  return (
    typeof e.client_event_id === 'string' &&
    e.client_event_id.length === 26 &&
    typeof e.user_word_id === 'string' &&
    typeof e.rating === 'string' &&
    RATINGS.includes(e.rating as ReviewRating)
  )
}

/** Unsent events, oldest first. Every storage access is guarded: private mode or a full disk must not break the review. */
export class ReviewOutbox {
  private readonly store: KeyValueStore | null

  constructor(store: KeyValueStore | null) {
    this.store = store
  }

  all(): ReviewEvent[] {
    try {
      const raw = this.store?.getItem(OUTBOX_KEY)
      if (!raw) return []
      const parsed: unknown = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed.filter(isEvent) : []
    } catch {
      return []
    }
  }

  private write(events: ReviewEvent[]): void {
    try {
      this.store?.setItem(OUTBOX_KEY, JSON.stringify(events.slice(-MAX_STORED)))
    } catch {
      /* storage unavailable: the in-memory flow still works */
    }
  }

  add(event: ReviewEvent): void {
    this.write([...this.all(), event])
  }

  remove(ids: ReadonlySet<string>): void {
    this.write(this.all().filter((e) => !ids.has(e.client_event_id)))
  }

  /** Word ids that have an unsent event: they must not be shown again before the server has them. */
  pendingWordIds(): Set<string> {
    return new Set(this.all().map((e) => e.user_word_id))
  }
}

/** Events the server has settled for good: applied (also duplicates) or rejected as unknown. `event_failed` stays for a retry. */
export function settledIds(results: ReviewEventResult[]): Set<string> {
  return new Set(results.filter((r) => r.ok || r.error.reason !== 'event_failed').map((r) => r.client_event_id))
}

export interface FlushOutcome {
  accepted: ReviewEventResult[]
  /** At least one event was refused because the daily heart allowance is exhausted. */
  heartsExhausted: boolean
  /** Events still in the outbox (network failure or event_failed). */
  remaining: number
  failed: boolean
}

/** Sends the outbox oldest-first in batches with the same client_event_ids. Stops at the first failed request. */
export async function flushOutbox(
  outbox: ReviewOutbox,
  post: (events: ReviewEvent[]) => Promise<ReviewEventResult[]>,
): Promise<FlushOutcome> {
  const accepted: ReviewEventResult[] = []
  let heartsExhausted = false
  let failed = false
  let batch = outbox.all().slice(0, REVIEW_BATCH_MAX)
  const tried = new Set<string>()
  while (batch.length > 0 && !batch.every((e) => tried.has(e.client_event_id))) {
    try {
      const results = await post(batch)
      outbox.remove(settledIds(results))
      accepted.push(...results.filter((r) => r.ok))
      heartsExhausted ||= results.some((r) => !r.ok && r.error.reason === 'hearts_exhausted')
      if (results.some((r) => !r.ok && r.error.reason === 'event_failed')) failed = true
    } catch (error) {
      // A 422 means the batch itself is invalid and nothing was applied: retrying it forever would block the outbox.
      if (isApiError(error) && error.status === 422) outbox.remove(new Set(batch.map((e) => e.client_event_id)))
      else {
        failed = true
        break
      }
    }
    for (const e of batch) tried.add(e.client_event_id)
    batch = outbox.all().filter((e) => !tried.has(e.client_event_id)).slice(0, REVIEW_BATCH_MAX)
  }
  return { accepted, heartsExhausted, remaining: outbox.all().length, failed }
}
