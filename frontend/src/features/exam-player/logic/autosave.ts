import { ApiError, type AnswerWrite, type SaveAnswersResult } from '../../../api'

/**
 * Autosave queue (EXAM_PLAYER_UI_SPEC 11.2). DOM-free and React-free.
 *
 * - Every edit gets the next `client_seq` of its question; the server applies a write only when its seq is higher
 *   than the stored one, so a retried or reordered batch can never overwrite newer input.
 * - Edits are batched: the first edit starts a timer of `intervalMs`, later edits join the same batch. One request is
 *   in flight at a time; edits made meanwhile wait for the next batch.
 * - An edit leaves the queue only after the server confirmed it (never on send), so a failed request loses nothing.
 * - Network and server failures are retried with exponential backoff (1s, 2s, 4s ... 30s) until they succeed.
 * - 409 attempt_taken_over / attempt_expired / attempt_closed stop the queue (`blocked`); the edits stay queued.
 * - 422 drops only the items the error keys point at (`answers.N.*`, they can never succeed) and counts them in
 *   `rejected`. A 422 about anything else (client_id, last_position) or any other non-retryable 4xx (401, 403, 404, ...)
 *   stops the queue as `rejected`: retrying cannot help and dropping the batch would lose answers silently.
 * - Only network errors, 5xx, 408 and 429 are retried.
 */

export type BlockReason = 'taken_over' | 'expired' | 'closed' | 'rejected'
export type SaveFailure = 'network' | 'server'

export interface AutosaveState {
  /** `retrying` = a request failed and the next attempt is waiting for its backoff. */
  status: 'idle' | 'saving' | 'retrying' | 'blocked'
  /** Questions with edits the server has not confirmed yet. */
  pending: number
  /** Consecutive failed requests; 0 after a success. */
  failures: number
  lastError: SaveFailure | null
  blocked: BlockReason | null
  /** Edits dropped because the server rejected them as invalid (422). */
  rejected: number
}

export interface QueueOptions {
  intervalMs: number
  send: (items: AnswerWrite[]) => Promise<SaveAnswersResult>
  /** Timer adapter; defaults to setTimeout. Returns a cancel function. */
  schedule?: (fn: () => void, ms: number) => () => void
}

interface Entry {
  seq: number
  value?: string | null
  flagged?: boolean
}

const BLOCK_REASONS: Record<string, BlockReason> = {
  attempt_taken_over: 'taken_over',
  attempt_expired: 'expired',
  attempt_closed: 'closed',
}

export const MAX_BACKOFF_MS = 30_000
/** The API takes at most 60 items per request. */
export const MAX_BATCH = 60
export const backoffMs = (failures: number): number => Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.max(0, failures - 1))

/** A 4xx other than 408 (timeout) and 429 (rate limit): the same request will be refused again. */
const isPermanent = (err: ApiError): boolean => err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429

const defaultSchedule = (fn: () => void, ms: number) => {
  const id = setTimeout(fn, ms)
  return () => clearTimeout(id)
}

export class AutosaveQueue {
  private readonly send: QueueOptions['send']
  private readonly schedule: NonNullable<QueueOptions['schedule']>
  private intervalMs: number
  private readonly seqs = new Map<string, number>()
  private readonly pending = new Map<string, Entry>()
  private readonly listeners = new Set<() => void>()
  private cancelTimer: (() => void) | null = null
  private cancelSleep: (() => void) | null = null
  private cancelRelease: (() => void) | null = null
  private wake: (() => void) | null = null
  private running: Promise<void> | null = null
  private drain = false
  private disposed = false
  private state: AutosaveState = { status: 'idle', pending: 0, failures: 0, lastError: null, blocked: null, rejected: 0 }

  constructor(options: QueueOptions) {
    this.send = options.send
    this.schedule = options.schedule ?? defaultSchedule
    this.intervalMs = options.intervalMs
  }

  /** Starts every question at its stored seq so the first edit after a reload is accepted. */
  seed(answers: { question_id: string; client_seq: number }[]): void {
    for (const a of answers) this.seqs.set(a.question_id, Math.max(this.seqs.get(a.question_id) ?? 0, a.client_seq))
  }

  getState = (): AutosaveState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Records an edit (value and/or flag). Later edits of one question before a send coalesce into one item. */
  set(questionId: string, patch: { value?: string | null; flagged?: boolean }): void {
    const seq = (this.seqs.get(questionId) ?? 0) + 1
    this.seqs.set(questionId, seq)
    const previous = this.pending.get(questionId)
    this.pending.set(questionId, { ...previous, ...patch, seq })
    this.update({})
    if (!this.running && !this.state.blocked && this.cancelTimer === null) {
      this.cancelTimer = this.schedule(() => {
        this.cancelTimer = null
        void this.run(false)
      }, this.intervalMs)
    }
  }

  /** Sends everything queued now and resolves when the queue is empty or blocked. Safe to call at any time. */
  flush(): Promise<void> {
    return this.run(true)
  }

  /** Skips the wait of a pending backoff (the browser came back online). */
  retryNow(): void {
    this.wake?.()
  }

  /** After a takeover the user chose to continue here: allow sending again. */
  unblock(): void {
    if (this.state.blocked === null) return
    this.update({ blocked: null, status: 'idle', failures: 0, lastError: null })
    void this.run(true)
  }

  /** The queued items with their seqs, for a final batch attached to the submit request. */
  pendingItems(): AnswerWrite[] {
    return this.items().slice(0, MAX_BATCH)
  }

  /** The attempt ended or the server refused writes: nothing queued can be sent, so forget it (no leave-page prompt). */
  clear(): void {
    this.pending.clear()
    this.cancelTimer?.()
    this.cancelTimer = null
    this.update({})
  }

  /** The owner went away: send what is queued now, and stop all retrying after `ms` whatever the network does. */
  release(ms: number): void {
    void this.run(true)
    this.cancelRelease?.()
    this.cancelRelease = this.schedule(() => this.dispose(), ms)
  }

  /** The owner is back (an effect re-run): cancels a scheduled dispose. */
  activate(): void {
    this.cancelRelease?.()
    this.cancelRelease = null
    this.disposed = false
  }

  dispose(): void {
    this.disposed = true
    this.cancelRelease?.()
    this.cancelRelease = null
    this.cancelTimer?.()
    this.cancelTimer = null
    this.wake?.()
    this.listeners.clear()
  }

  private items(): AnswerWrite[] {
    return [...this.pending].map(([question_id, e]) => ({
      question_id,
      client_seq: e.seq,
      ...(e.value !== undefined ? { value: e.value } : {}),
      ...(e.flagged !== undefined ? { flagged: e.flagged } : {}),
    }))
  }

  private update(patch: Partial<AutosaveState>): void {
    this.state = { ...this.state, ...patch, pending: this.pending.size }
    for (const l of this.listeners) l()
  }

  private run(drain: boolean): Promise<void> {
    if (drain) this.drain = true
    this.cancelTimer?.()
    this.cancelTimer = null
    if (!this.running) {
      this.running = this.loop().finally(() => {
        this.running = null
        this.drain = false
      })
    }
    return this.running
  }

  private async loop(): Promise<void> {
    while (this.pending.size > 0 && !this.state.blocked && !this.disposed) {
      const batch = this.items().slice(0, MAX_BATCH)
      this.update({ status: 'saving' })
      try {
        const res = await this.send(batch)
        this.confirm(batch, res)
        this.update({ status: 'idle', failures: 0, lastError: null })
      } catch (err) {
        if (!(await this.fail(err, batch))) break
        continue
      }
      // More than one request worth of edits: keep going. Otherwise honour the batching interval unless a caller asked to drain now.
      if (this.pending.size > 0 && !this.drain && batch.length < MAX_BATCH) {
        this.cancelTimer = this.schedule(() => {
          this.cancelTimer = null
          void this.run(false)
        }, this.intervalMs)
        break
      }
    }
    if (!this.state.blocked) this.update({ status: 'idle' })
  }

  /** Applies a response: confirmed edits leave the queue, newer ones stay; a higher stored seq re-sequences. */
  private confirm(batch: AnswerWrite[], res: SaveAnswersResult): void {
    const byId = new Map(res.results.map((r) => [r.question_id, r]))
    for (const sent of batch) {
      const entry = this.pending.get(sent.question_id)
      if (!entry) continue
      const r = byId.get(sent.question_id)
      if (r && !r.applied && r.client_seq > sent.client_seq) {
        // The server holds a higher seq than ours (another window wrote it): keep the edit and send it again above it.
        const next = r.client_seq + 1
        this.seqs.set(sent.question_id, Math.max(this.seqs.get(sent.question_id) ?? 0, next))
        this.pending.set(sent.question_id, { ...entry, seq: Math.max(entry.seq, next) })
      } else if (entry.seq === sent.client_seq) {
        this.pending.delete(sent.question_id)
      }
      // entry.seq > sent seq: a newer edit is queued and goes in the next batch.
    }
  }

  /** Returns true when the loop should try again. */
  private async fail(err: unknown, batch: AnswerWrite[]): Promise<boolean> {
    if (err instanceof ApiError) {
      const reason = err.status === 409 && err.reason ? BLOCK_REASONS[err.reason] : undefined
      if (reason) {
        this.update({ status: 'blocked', blocked: reason })
        return false
      }
      if (err.status === 422) {
        if (this.dropRejected(err, batch)) return true
        this.update({ status: 'blocked', blocked: 'rejected' })
        return false
      }
      // A refusal that retrying cannot fix (401, 403, 404, an unknown 409, ...): stop and tell the candidate.
      if (isPermanent(err)) {
        this.update({ status: 'blocked', blocked: 'rejected' })
        return false
      }
    }
    const failures = this.state.failures + 1
    const lastError: SaveFailure = err instanceof ApiError && err.status === 0 ? 'network' : 'server'
    this.update({ status: 'retrying', failures, lastError })
    // A 429 may say how long to wait (Retry-After, seconds).
    const retryAfterMs = err instanceof ApiError ? (err.retryAfter ?? 0) * 1000 : 0
    await this.sleep(Math.max(backoffMs(failures), Math.min(retryAfterMs, MAX_BACKOFF_MS)))
    return !this.disposed
  }

  /** Drops the items a 422 points at. Returns false (and drops nothing) when the error is about something else. */
  private dropRejected(err: ApiError, batch: AnswerWrite[]): boolean {
    const indexes = new Set<number>()
    let other = false
    for (const key of Object.keys(err.errors ?? {})) {
      const m = /^answers\.(\d+)(\.|$)/.exec(key)
      if (m) indexes.add(Number(m[1]))
      else other = true
    }
    if (indexes.size === 0 || other) return false
    const rejected = batch.filter((_, i) => indexes.has(i))
    for (const item of rejected) {
      const entry = this.pending.get(item.question_id)
      if (entry && entry.seq === item.client_seq) this.pending.delete(item.question_id)
    }
    this.update({ rejected: this.state.rejected + rejected.length })
    return true
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        this.cancelSleep?.()
        this.cancelSleep = null
        this.wake = null
        resolve()
      }
      this.wake = done
      this.cancelSleep = this.schedule(done, ms)
    })
  }
}
