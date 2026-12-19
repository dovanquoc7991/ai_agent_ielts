import { isApiError, type FinalizeBody, type Recording } from '../../api'

/**
 * The segment upload queue of one take: a FIFO with ONE request in flight (so the server receives the slices in
 * order), exponential backoff with jitter on network and server errors, waiting while the browser is offline, resume from
 * the server's own view after a failure, and the finalize call once the recording has ended. Audio is never dropped:
 * every slice stays in memory until the take is finalized (a take is capped at about 25 MB), which is also what lets a
 * 409 `segments_missing` be answered by sending exactly those slices again. Nothing here touches the DOM or React.
 */

export interface UploadTransport {
  put(seq: number, bytes: Blob, sha256: string | undefined): Promise<void>
  finalize(body: FinalizeBody): Promise<Recording>
  /** The server's view of the take (`received_seqs`): used to resume after a failure. */
  status(): Promise<Recording>
}

export type UploadPhase = 'idle' | 'uploading' | 'offline' | 'retrying' | 'finalizing' | 'done' | 'failed' | 'blocked'

export interface UploadFailure {
  /** `auth`: the session is gone (keep the data, sign in again); `locked`: the exam no longer takes this audio; `rejected`: the server refused it; `server`: it kept failing; `incomplete`: slices the server wants are not held. */
  kind: 'auth' | 'locked' | 'rejected' | 'server' | 'incomplete'
  reason: string | null
  /** Retrying cannot help (the exam is closed, the audio was refused). */
  permanent: boolean
}

export interface UploadState {
  phase: UploadPhase
  /** Slices the server has stored. */
  sent: number
  /** Slices produced so far (final once the recording has stopped). */
  total: number
  bytesSent: number
  bytesTotal: number
  /** The recording has ended: `total` will not grow. */
  stopped: boolean
  failure: UploadFailure | null
  /** The finalized take, once `phase` is `done`. */
  recording: Recording | null
}

export interface UploaderOptions {
  /** A slice larger than this is cut in smaller consecutive ones (the stream is concatenated by the server). */
  segmentMaxBytes?: number
  isOnline?: () => boolean
  hash?: (blob: Blob) => Promise<string | undefined>
  random?: () => number
  /** Server (5xx) and checksum errors are retried this many times in a row, then the take is shown as failed (network errors never stop retrying). */
  maxServerRetries?: number
}

export const DEFAULT_SEGMENT_MAX = 262_144
const BACKOFF_BASE_MS = 1000
const BACKOFF_CAP_MS = 30_000
const LOCKED_REASONS = new Set(['upload_window_closed', 'attempt_closed', 'attempt_expired', 'recording_closed', 'recording_locked'])

/** 1, 2, 4, 8 ... capped at 30 seconds, with 20 percent jitter either way. `attempt` starts at 1. */
export function backoffMs(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempt - 1))
  return Math.round(base * (0.8 + 0.4 * random()))
}

/** sha256 as lower-case hex when the browser can compute it (secure context); undefined otherwise: the checksum is optional. */
export async function sha256Hex(blob: Blob): Promise<string | undefined> {
  try {
    if (typeof crypto === 'undefined' || typeof crypto.subtle?.digest !== 'function' || typeof blob.arrayBuffer !== 'function') return undefined
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return undefined
  }
}

type Verdict =
  | { kind: 'transient'; limited: boolean; waitMs?: number }
  | { kind: 'auth' }
  | { kind: 'missing'; seqs: number[] }
  | { kind: 'permanent'; failure: UploadFailure }

/** Maps a failed request to what the queue does next. */
export function classifyUploadError(error: unknown): Verdict {
  if (!isApiError(error)) return { kind: 'transient', limited: true }
  if (error.status === 0) return { kind: 'transient', limited: false }
  if (error.status === 429) return { kind: 'transient', limited: false, waitMs: error.retryAfter ? error.retryAfter * 1000 : undefined }
  if (error.status === 401) return { kind: 'auth' }
  if (error.status >= 500) return { kind: 'transient', limited: true }
  const reason = error.reason ?? null
  if (error.status === 409 && reason === 'segments_missing') {
    const raw = (error.data as { missing?: unknown } | undefined)?.missing
    const seqs = Array.isArray(raw) ? raw.filter((n): n is number => Number.isInteger(n) && n >= 0) : []
    return { kind: 'missing', seqs }
  }
  if (error.status === 422 && reason === 'checksum_mismatch') return { kind: 'transient', limited: true }
  const locked = reason !== null && LOCKED_REASONS.has(reason)
  return { kind: 'permanent', failure: { kind: locked ? 'locked' : 'rejected', reason, permanent: true } }
}

export class SegmentUploader {
  private readonly blobs = new Map<number, Blob>()
  private readonly acked = new Set<number>()
  private pending: number[] = []
  private nextSeq = 0
  private transport: UploadTransport | null = null
  private stopInfo: { durationMs: number } | null = null
  private running = false
  private again = false
  private disposed = false
  private attempts = 0
  private wake: (() => void) | null = null
  private sleepTimer: ReturnType<typeof setTimeout> | null = null
  private readonly listeners = new Set<() => void>()
  private state: UploadState = { phase: 'idle', sent: 0, total: 0, bytesSent: 0, bytesTotal: 0, stopped: false, failure: null, recording: null }

  private readonly segmentMax: number
  private readonly isOnline: () => boolean
  private readonly hash: (blob: Blob) => Promise<string | undefined>
  private readonly random: () => number
  private readonly maxServerRetries: number

  constructor(options: UploaderOptions = {}) {
    this.segmentMax = options.segmentMaxBytes ?? DEFAULT_SEGMENT_MAX
    this.isOnline = options.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine))
    this.hash = options.hash ?? sha256Hex
    this.random = options.random ?? Math.random
    this.maxServerRetries = options.maxServerRetries ?? 6
  }

  getState = (): UploadState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private set(patch: Partial<UploadState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((l) => l())
  }

  /** The take exists on the server: sending can begin (slices recorded before this moment were held). */
  attach(transport: UploadTransport, segmentMaxBytes?: number) {
    this.transport = transport
    if (segmentMaxBytes && segmentMaxBytes > 0) this.cut = segmentMaxBytes
    void this.kick()
  }
  private cut = 0

  /** A chunk from the recorder. An empty chunk is ignored; a big one is cut in consecutive slices. */
  enqueue(blob: Blob) {
    if (this.disposed || this.stopInfo || blob.size === 0) return
    const max = this.cut > 0 ? this.cut : this.segmentMax
    for (let offset = 0; offset < blob.size; offset += max) {
      const piece = blob.size <= max ? blob : blob.slice(offset, offset + max, blob.type)
      const seq = this.nextSeq++
      this.blobs.set(seq, piece)
      this.pending.push(seq)
      this.set({ total: this.nextSeq, bytesTotal: this.state.bytesTotal + piece.size })
    }
    void this.kick()
  }

  /** The recording has ended: once every slice is stored the take is finalized. */
  stop(durationMs: number) {
    if (this.disposed || this.stopInfo) return
    this.stopInfo = { durationMs }
    this.set({ stopped: true })
    void this.kick()
  }

  /** The browser is online again: stop waiting. */
  notifyOnline() {
    this.wakeUp()
  }

  /** The student pressed Retry (or a failed take is tried again): continue from what the server has. */
  async retry() {
    if (this.disposed || (this.state.phase !== 'failed' && this.state.phase !== 'blocked')) return
    this.attempts = 0
    this.set({ phase: 'idle', failure: null })
    if (this.transport) {
      try {
        this.applyReceived(await this.transport.status())
      } catch {
        // The server's view is not needed: every send is idempotent.
      }
    }
    void this.kick()
  }

  dispose() {
    this.disposed = true
    this.wakeUp()
  }

  /** Marks what the server holds as sent, so only the rest is uploaded (resume from `next_seq`). */
  private applyReceived(recording: Recording) {
    for (const [from, to] of recording.received_seqs) {
      for (let seq = from; seq <= to; seq++) if (this.blobs.has(seq)) this.acked.add(seq)
    }
    this.pending = this.pending.filter((seq) => !this.acked.has(seq))
    this.recount()
  }

  private recount() {
    let bytes = 0
    for (const seq of this.acked) bytes += this.blobs.get(seq)?.size ?? 0
    this.set({ sent: this.acked.size, bytesSent: bytes })
  }

  private wakeUp() {
    if (this.sleepTimer !== null) clearTimeout(this.sleepTimer)
    this.sleepTimer = null
    const wake = this.wake
    this.wake = null
    wake?.()
  }

  private wait(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      this.wake = resolve
      if (ms > 0) {
        this.sleepTimer = setTimeout(() => {
          this.sleepTimer = null
          this.wake = null
          resolve()
        }, ms)
      }
    })
  }

  private async kick() {
    if (!this.transport) return
    if (this.running) {
      // A loop that is about to return "idle" must look again: this call may have added work.
      this.again = true
      return
    }
    this.running = true
    try {
      do {
        this.again = false
        await this.run(this.transport)
      } while (this.again && !this.disposed)
    } finally {
      this.running = false
    }
  }

  private async run(transport: UploadTransport) {
    while (!this.disposed) {
      const { phase } = this.state
      if (phase === 'failed' || phase === 'blocked' || phase === 'done') return
      if (!this.isOnline()) {
        this.set({ phase: 'offline' })
        await this.wait(0)
        continue
      }
      const seq = this.pending[0]
      try {
        if (seq !== undefined) {
          this.set({ phase: 'uploading' })
          const blob = this.blobs.get(seq) as Blob
          await transport.put(seq, blob, await this.hash(blob))
          this.pending.shift()
          this.acked.add(seq)
          this.attempts = 0
          this.recount()
        } else if (this.stopInfo) {
          this.set({ phase: 'finalizing' })
          const ordered = Array.from({ length: this.nextSeq }, (_, i) => this.blobs.get(i) as Blob)
          const recording = await transport.finalize({
            segment_count: this.nextSeq,
            total_bytes: this.state.bytesTotal,
            duration_ms: Math.max(1, Math.round(this.stopInfo.durationMs)),
            ...(await this.wholeHash(ordered)),
          })
          this.blobs.clear()
          this.set({ phase: 'done', recording, failure: null })
          return
        } else {
          this.set({ phase: 'idle' })
          return
        }
      } catch (error) {
        if (this.disposed) return
        if (!(await this.onError(error))) return
      }
    }
  }

  private async wholeHash(ordered: Blob[]): Promise<{ sha256?: string }> {
    const sha256 = await this.hash(new Blob(ordered, { type: ordered[0]?.type }))
    return sha256 ? { sha256 } : {}
  }

  /** Returns true when the loop should go on (after a wait or a re-queue), false when it must stop. */
  private async onError(error: unknown): Promise<boolean> {
    const verdict = classifyUploadError(error)
    switch (verdict.kind) {
      case 'transient': {
        this.attempts += 1
        if (verdict.limited && this.attempts > this.maxServerRetries) {
          this.set({ phase: 'failed', failure: { kind: 'server', reason: isApiError(error) ? (error.reason ?? null) : null, permanent: false } })
          return false
        }
        if (!this.isOnline()) return true
        this.set({ phase: 'retrying' })
        await this.wait(verdict.waitMs ?? backoffMs(this.attempts, this.random))
        return true
      }
      case 'auth':
        this.set({ phase: 'blocked', failure: { kind: 'auth', reason: null, permanent: false } })
        return false
      case 'missing': {
        const held = verdict.seqs.filter((seq) => this.blobs.has(seq))
        if (verdict.seqs.length === 0 || held.length !== verdict.seqs.length) {
          this.set({ phase: 'failed', failure: { kind: 'incomplete', reason: 'segments_missing', permanent: true } })
          return false
        }
        for (const seq of held) this.acked.delete(seq)
        this.pending = Array.from(new Set([...held, ...this.pending])).sort((a, b) => a - b)
        this.recount()
        return true
      }
      case 'permanent':
        this.set({ phase: 'failed', failure: verdict.failure })
        return false
    }
  }
}
