import { isAllowedMime, pickMimeType } from './mime'
import type { StopReason } from './recorderMachine'

/**
 * Browser capture: getUserMedia and MediaRecorder behind a small injectable environment (so tests and a future native
 * adapter can replace it). Every call that opens the microphone has a matching call that stops the tracks.
 */

export interface CaptureEnv {
  mediaDevices?: { getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream> }
  MediaRecorderCtor?: typeof MediaRecorder
  isSecureContext?: boolean
}

/** Why the microphone cannot be used: the student fixes it, or has to use another browser. */
export type CaptureProblem = 'denied' | 'no_device' | 'unsupported' | 'insecure'

export class CaptureError extends Error {
  readonly problem: CaptureProblem
  constructor(problem: CaptureProblem) {
    super(problem)
    this.name = 'CaptureError'
    this.problem = problem
  }
}

export function browserEnv(): CaptureEnv {
  if (typeof window === 'undefined') return {}
  return {
    mediaDevices: typeof navigator === 'undefined' ? undefined : navigator.mediaDevices,
    MediaRecorderCtor: typeof MediaRecorder === 'undefined' ? undefined : MediaRecorder,
    isSecureContext: window.isSecureContext,
  }
}

/** Static checks that need no permission: a secure page, getUserMedia and MediaRecorder. */
export function checkSupport(env: CaptureEnv): CaptureProblem | null {
  if (env.isSecureContext === false) return 'insecure'
  if (!env.mediaDevices || typeof env.mediaDevices.getUserMedia !== 'function' || !env.MediaRecorderCtor) return 'unsupported'
  return null
}

/** Maps a getUserMedia rejection to a problem the student can act on. */
export function problemOf(error: unknown): CaptureProblem {
  const name = typeof error === 'object' && error !== null ? String((error as { name?: unknown }).name) : ''
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied'
  if (name === 'TypeError') return 'unsupported'
  // NotFoundError, OverconstrainedError, NotReadableError (in use by another app), AbortError: nothing usable.
  return 'no_device'
}

export async function openMicrophone(env: CaptureEnv): Promise<MediaStream> {
  const problem = checkSupport(env)
  if (problem) throw new CaptureError(problem)
  try {
    return await (env.mediaDevices as NonNullable<CaptureEnv['mediaDevices']>).getUserMedia({ audio: true })
  } catch (error) {
    throw new CaptureError(problemOf(error))
  }
}

export function stopTracks(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((track) => track.stop())
}

/** The recording type for this browser: the first supported of the preference list, else the browser default if the server accepts it. */
export function resolveMimeType(env: CaptureEnv, stream: MediaStream): string {
  const Ctor = env.MediaRecorderCtor
  if (!Ctor) throw new CaptureError('unsupported')
  const picked = pickMimeType(typeof Ctor.isTypeSupported === 'function' ? (type) => Ctor.isTypeSupported(type) : undefined)
  if (picked) return picked
  let fallback = ''
  try {
    fallback = new Ctor(stream).mimeType
  } catch {
    // No recorder at all for this stream.
  }
  if (!fallback || !isAllowedMime(fallback)) throw new CaptureError('unsupported')
  return fallback
}

export interface TakeRecorderHooks {
  onChunk: (blob: Blob) => void
  /** The recorder stopped and delivered its last data. `durationMs` excludes paused time. */
  onEnded: (info: { durationMs: number; reason: StopReason }) => void
}

export interface TakeRecorderOptions {
  mimeType: string
  timesliceMs: number
  /** Stop by itself after this much recorded time (0 = no limit). */
  limitMs: number
  audioBitsPerSecond?: number
  now?: () => number
}

/**
 * One take on one stream. `start` begins a recording that delivers a chunk every `timesliceMs`; `stop` ends it (the last
 * chunk still arrives); a lost microphone or a recorder error ends it too, keeping what was captured. The tracks are
 * stopped when it ends, however it ends.
 */
export class TakeRecorder {
  readonly mimeType: string
  private readonly recorder: MediaRecorder
  private readonly now: () => number
  private startedAt = 0
  private pausedAt: number | null = null
  private pausedTotal = 0
  private requested: StopReason | null = null
  private ended = false
  private limitTimer: ReturnType<typeof setTimeout> | null = null

  private readonly stream: MediaStream
  private readonly hooks: TakeRecorderHooks
  private readonly options: TakeRecorderOptions

  constructor(env: CaptureEnv, stream: MediaStream, hooks: TakeRecorderHooks, options: TakeRecorderOptions) {
    this.stream = stream
    this.hooks = hooks
    this.options = options
    const Ctor = env.MediaRecorderCtor as typeof MediaRecorder
    this.now = options.now ?? Date.now
    this.recorder = new Ctor(stream, { mimeType: options.mimeType, audioBitsPerSecond: options.audioBitsPerSecond ?? 48_000 })
    this.mimeType = options.mimeType
    this.recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) hooks.onChunk(event.data)
    }
    this.recorder.onstop = () => this.finish(this.requested ?? 'interrupted')
    this.recorder.onerror = () => this.end('interrupted')
    for (const track of stream.getAudioTracks()) track.onended = () => this.end('device_lost')
  }

  start() {
    this.startedAt = this.now()
    this.recorder.start(this.options.timesliceMs)
    this.armLimit(this.options.limitMs)
  }

  /** Recorded milliseconds so far (paused time excluded). */
  elapsedMs(): number {
    if (this.startedAt === 0) return 0
    const until = this.pausedAt ?? this.now()
    return Math.max(0, until - this.startedAt - this.pausedTotal)
  }

  pause() {
    if (this.ended || this.pausedAt !== null || this.recorder.state !== 'recording') return
    this.pausedAt = this.now()
    this.clearLimit()
    this.recorder.pause()
  }

  resume() {
    if (this.ended || this.pausedAt === null) return
    this.pausedTotal += this.now() - this.pausedAt
    this.pausedAt = null
    this.recorder.resume()
    if (this.options.limitMs > 0) this.armLimit(this.options.limitMs - this.elapsedMs())
  }

  stop(reason: StopReason = 'user') {
    this.end(reason)
  }

  /** Stops everything without waiting for the last chunk (unmount). Chunks that still arrive are delivered by `onChunk`. */
  dispose() {
    this.end('interrupted')
  }

  private armLimit(ms: number) {
    this.clearLimit()
    if (this.options.limitMs <= 0) return
    this.limitTimer = setTimeout(() => this.end('limit'), Math.max(0, ms))
  }

  private clearLimit() {
    if (this.limitTimer !== null) clearTimeout(this.limitTimer)
    this.limitTimer = null
  }

  private end(reason: StopReason) {
    if (this.ended) return
    this.requested = this.requested ?? reason
    this.clearLimit()
    if (this.recorder.state === 'inactive') {
      this.finish(this.requested)
      return
    }
    try {
      this.recorder.stop()
    } catch {
      this.finish(this.requested)
    }
  }

  private finish(reason: StopReason) {
    if (this.ended) return
    this.ended = true
    this.clearLimit()
    const durationMs = this.elapsedMs()
    stopTracks(this.stream)
    this.hooks.onEnded({ durationMs, reason })
  }
}
