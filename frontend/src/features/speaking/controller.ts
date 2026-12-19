import {
  createRecording,
  discardRecording,
  finalizeRecording,
  getRecording,
  isApiError,
  listRecordings,
  uploadSegment,
  type CreateRecordingBody,
  type FinalizeBody,
  type Recording,
  type RecordingListMeta,
  type UploadLimits,
} from '../../api'
import { browserEnv, checkSupport, CaptureError, openMicrophone, resolveMimeType, stopTracks, TakeRecorder, type CaptureEnv } from './capture'
import { initialRecorderState, isUnsaved, recorderReducer, type RecorderEvent, type RecorderState } from './recorderMachine'
import { backoffMs, SegmentUploader, type UploadState, type UploadTransport } from './uploadQueue'

/**
 * Everything the Speaking workspace needs behind one object, with no React and no DOM of its own: the microphone check,
 * one recording at a time (capture, chunked upload, finalize), the takes found on the server after a reload, discarding a
 * take for a new one, and the "is anything unsaved" question the page asks before it lets the student leave. The workspace
 * reads it through `useSpeaking`. Uploads keep running after the page that started them is gone (they are plain async tasks).
 */

/** One Speaking question as the recorder needs it (from `question.timing`). */
export interface SpeakingQuestion {
  id: string
  part: 1 | 2 | 3
  prepSeconds: number
  responseSeconds: number
  maxDurationMs: number
}

export interface SpeakingApi {
  list(attemptId: string): Promise<{ data: Recording[]; meta: RecordingListMeta }>
  create(attemptId: string, body: CreateRecordingBody): Promise<{ recording: Recording; upload: UploadLimits }>
  put(id: string, seq: number, bytes: Blob, type: string, sha256?: string): Promise<unknown>
  finalize(id: string, body: FinalizeBody): Promise<Recording>
  get(id: string): Promise<Recording>
  discard(id: string): Promise<unknown>
}

export const realSpeakingApi: SpeakingApi = {
  list: (attemptId) => listRecordings(attemptId),
  create: (attemptId, body) => createRecording(attemptId, body),
  put: (id, seq, bytes, type, sha256) => uploadSegment(id, seq, bytes, type, sha256),
  finalize: (id, body) => finalizeRecording(id, body),
  get: (id) => getRecording(id),
  discard: (id) => discardRecording(id),
}

/** Why a take could not start (shown next to the Start button). */
export type TakeProblem = 'take_limit' | 'in_progress' | 'closed' | 'out_of_order' | 'create_failed' | 'discard_failed'

export interface TakeView {
  questionId: string
  state: RecorderState
  /** Takes used for this question, discarded ones included (the server counts them against `max_takes`). */
  takeNo: number
  recording: Recording | null
  upload: UploadState | null
  /** Recorded length of the take that was just made, null otherwise. */
  durationMs: number | null
  /** Recording limit of the running take. */
  limitMs: number
  problem: TakeProblem | null
  /** The evaluated take never finished uploading (the audio is partial). */
  incomplete: boolean
  /** The microphone is being opened (Start was pressed). */
  starting: boolean
  /** The page went to the background while recording. */
  backgrounded: boolean
}

export interface SpeakingSnapshot {
  mic: RecorderState
  meta: RecordingListMeta | null
  loaded: boolean
  loadFailed: boolean
  takes: Record<string, TakeView>
  /** The question being recorded (capturing or stopping), null otherwise. */
  activeId: string | null
}

export interface ControllerOptions {
  api?: SpeakingApi
  env?: CaptureEnv
  /** A take became safe on the server (true) or was discarded (false): the footer shows it as answered. */
  onSaved?: (questionId: string, saved: boolean) => void
  timesliceMs?: number
  now?: () => number
  isOnline?: () => boolean
  newId?: () => string
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

interface ActiveTake {
  question: SpeakingQuestion
  recorder: TakeRecorder
  uploader: SegmentUploader
  /** The create call was given up, or the page released the take: late results are ignored. */
  aborted: boolean
}

const CREATE_FATAL: Record<string, TakeProblem> = {
  take_limit_reached: 'take_limit',
  recording_in_progress: 'in_progress',
  attempt_closed: 'closed',
  attempt_expired: 'closed',
  out_of_order: 'out_of_order',
}

export class SpeakingController {
  private readonly api: SpeakingApi
  private readonly env: CaptureEnv
  private readonly options: ControllerOptions
  private readonly listeners = new Set<() => void>()
  private readonly uploaders = new Map<string, SegmentUploader>()
  private active: ActiveTake | null = null
  private armed: MediaStream | null = null
  private snapshot: SpeakingSnapshot

  private readonly attemptId: string

  constructor(attemptId: string, options: ControllerOptions = {}) {
    this.attemptId = attemptId
    this.options = options
    this.api = options.api ?? realSpeakingApi
    this.env = options.env ?? browserEnv()
    const mic = initialRecorderState()
    const problem = checkSupport(this.env)
    this.snapshot = {
      mic: problem === null ? mic : recorderReducer(mic, { type: problem === 'insecure' ? 'INSECURE' : 'UNSUPPORTED' }),
      meta: null,
      loaded: false,
      loadFailed: false,
      takes: {},
      activeId: null,
    }
  }

  /* ---------- store ---------- */

  getSnapshot = (): SpeakingSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private commit(patch: Partial<SpeakingSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach((l) => l())
  }

  private pausable = () => this.snapshot.meta?.pausable === true

  /** The state of one question (a question nobody has touched is ready, with no take). */
  view(id: string): TakeView {
    return this.take(id)
  }

  private take(id: string): TakeView {
    return (
      this.snapshot.takes[id] ?? {
        questionId: id,
        state: initialRecorderState(this.pausable(), 'ready'),
        takeNo: 0,
        recording: null,
        upload: null,
        durationMs: null,
        limitMs: 0,
        problem: null,
        incomplete: false,
        starting: false,
        backgrounded: false,
      }
    )
  }

  private patch(id: string, patch: Partial<TakeView>) {
    const next = { ...this.take(id), ...patch }
    this.commit({ takes: { ...this.snapshot.takes, [id]: next }, activeId: this.activeIdFor(id, next) })
  }

  private dispatch(id: string, event: RecorderEvent) {
    const view = this.take(id)
    const state = recorderReducer(view.state, event)
    if (state !== view.state) this.patch(id, { state })
  }

  private activeIdFor(id: string, view: TakeView): string | null {
    const capturing = view.state.phase === 'recording' || view.state.phase === 'paused' || view.state.phase === 'stopping' || view.starting
    if (capturing) return id
    return this.snapshot.activeId === id ? null : this.snapshot.activeId
  }

  /* ---------- microphone ---------- */

  private micEvent(event: RecorderEvent) {
    const mic = recorderReducer(this.snapshot.mic, event)
    if (mic !== this.snapshot.mic) this.commit({ mic })
  }

  private micFailed(error: unknown) {
    const problem = error instanceof CaptureError ? error.problem : 'no_device'
    this.micEvent({ type: problem === 'denied' ? 'DENIED' : problem === 'insecure' ? 'INSECURE' : problem === 'unsupported' ? 'UNSUPPORTED' : 'NO_DEVICE' })
  }

  /** The pre-check (from a click): ask for the microphone, make sure a recording type exists, then let go of it again. */
  async checkMic() {
    this.micEvent({ type: 'REQUEST' })
    if (this.snapshot.mic.phase !== 'requesting') return
    let stream: MediaStream | null = null
    try {
      stream = await openMicrophone(this.env)
      resolveMimeType(this.env, stream)
      this.micEvent({ type: 'GRANTED' })
    } catch (error) {
      this.micFailed(error)
    } finally {
      stopTracks(stream)
    }
  }

  /** Opens the microphone ahead of an automatic start (preparation time): the page must show that it is not recording yet. */
  async arm(): Promise<boolean> {
    if (this.armed) return true
    try {
      this.armed = await openMicrophone(this.env)
      return true
    } catch (error) {
      this.micFailed(error)
      return false
    }
  }

  disarm() {
    stopTracks(this.armed)
    this.armed = null
  }

  /* ---------- takes on the server (reload recovery) ---------- */

  async load() {
    let list: { data: Recording[]; meta: RecordingListMeta }
    try {
      list = await this.api.list(this.attemptId)
    } catch {
      this.commit({ loaded: true, loadFailed: true })
      return
    }
    this.commit({ meta: list.meta, loaded: true, loadFailed: false })
    const byQuestion = new Map<string, Recording[]>()
    for (const r of list.data) byQuestion.set(r.question_id, [...(byQuestion.get(r.question_id) ?? []), r])
    for (const [questionId, takes] of byQuestion) {
      const current = this.take(questionId).state.phase
      // A take of this page (recording, uploading) is the truth; only an idle question is filled from the server.
      if (current !== 'ready' && current !== 'idle') continue
      if (this.uploaders.has(questionId)) continue
      const latest = [...takes].reverse().find((r) => r.status !== 'DISCARDED' && r.status !== 'DELETED')
      const base: Partial<TakeView> = { takeNo: takes.length, state: initialRecorderState(list.meta.pausable, 'ready') }
      if (!latest) {
        this.patch(questionId, base)
      } else if (latest.status === 'COMPLETE') {
        this.patch(questionId, { ...base, recording: latest, durationMs: latest.duration_ms, state: initialRecorderState(list.meta.pausable, 'uploaded') })
        this.options.onSaved?.(questionId, true)
      } else {
        // Recording, uploading, assembling, failed or interrupted, and no audio in this browser any more: the partial take stands.
        this.patch(questionId, { ...base, recording: latest, incomplete: true, state: initialRecorderState(list.meta.pausable, 'interrupted') })
      }
    }
  }

  /* ---------- recording ---------- */

  async start(question: SpeakingQuestion) {
    if (this.active) return
    const view = this.take(question.id)
    if (view.state.phase !== 'ready' || view.starting) return
    const max = this.snapshot.meta?.max_takes
    if (max !== undefined && view.takeNo >= max) {
      this.patch(question.id, { problem: 'take_limit' })
      return
    }
    this.patch(question.id, { starting: true, problem: null, incomplete: false, backgrounded: false })

    const stream = this.armed
    this.armed = null
    let micStream: MediaStream
    let mime: string
    try {
      micStream = stream ?? (await openMicrophone(this.env))
      mime = resolveMimeType(this.env, micStream)
    } catch (error) {
      stopTracks(stream)
      this.micFailed(error)
      this.patch(question.id, { starting: false })
      return
    }

    const limitMs = Math.min(question.responseSeconds > 0 ? question.responseSeconds * 1000 : question.maxDurationMs, question.maxDurationMs)
    const uploader = new SegmentUploader({ segmentMaxBytes: this.snapshot.meta?.segment_max_bytes, isOnline: this.options.isOnline })
    const active: ActiveTake = { question, uploader, aborted: false, recorder: undefined as unknown as TakeRecorder }
    active.recorder = new TakeRecorder(
      this.env,
      micStream,
      { onChunk: (blob) => uploader.enqueue(blob), onEnded: (info) => this.ended(active, info) },
      { mimeType: mime, timesliceMs: this.options.timesliceMs ?? 5000, limitMs, now: this.options.now },
    )
    this.active = active
    this.uploaders.set(question.id, uploader)
    uploader.subscribe(() => this.sync(question.id))
    try {
      active.recorder.start()
    } catch {
      this.abort(active, 'create_failed')
      return
    }
    this.patch(question.id, {
      starting: false,
      limitMs,
      durationMs: null,
      recording: null,
      upload: uploader.getState(),
      state: recorderReducer({ ...view.state, pausable: this.pausable() }, { type: 'START' }),
    })
    void this.createTake(active, mime)
  }

  /** Creates the take while the recorder already runs (no audio is lost); a network failure is retried with the same idempotency key. */
  private async createTake(active: ActiveTake, mime: string) {
    const { question, uploader } = active
    const body: CreateRecordingBody = { question_id: question.id, client_recording_id: (this.options.newId ?? uuid)(), mime_type: mime }
    for (let attempt = 1; !active.aborted; attempt++) {
      try {
        const { recording, upload } = await this.api.create(this.attemptId, body)
        if (active.aborted) return
        uploader.attach(this.transport(recording.id, mime), upload.segment_max_bytes)
        this.patch(question.id, { recording, takeNo: Math.max(this.take(question.id).takeNo, recording.take_no) })
        return
      } catch (error) {
        if (active.aborted) return
        const reason = isApiError(error) ? error.reason : undefined
        const fatal = isApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 401 && error.status !== 429
        if (fatal) {
          this.abort(active, (reason && CREATE_FATAL[reason]) || 'create_failed')
          return
        }
        await new Promise<void>((resolve) => setTimeout(resolve, backoffMs(attempt)))
      }
    }
  }

  private transport(id: string, mime: string): UploadTransport {
    return {
      put: async (seq, bytes, sha256) => void (await this.api.put(id, seq, bytes, mime, sha256)),
      finalize: (body) => this.api.finalize(id, body),
      status: () => this.api.get(id),
    }
  }

  /** The take cannot exist (limit reached, closed): drop the audio, release the microphone, tell the student. */
  private abort(active: ActiveTake, problem: TakeProblem) {
    active.aborted = true
    active.uploader.dispose()
    this.uploaders.delete(active.question.id)
    active.recorder.dispose()
    if (this.active === active) this.active = null
    this.patch(active.question.id, { state: initialRecorderState(this.pausable(), 'ready'), upload: null, problem, starting: false })
  }

  private ended(active: ActiveTake, info: { durationMs: number; reason: 'user' | 'limit' | 'device_lost' | 'interrupted' }) {
    if (active.aborted) return
    if (this.active === active) this.active = null
    const id = active.question.id
    const hasAudio = active.uploader.getState().total > 0
    const view = this.take(id)
    let state = recorderReducer(view.state, { type: 'STOP', reason: info.reason })
    state = recorderReducer(state, { type: 'STOPPED', hasAudio })
    const durationMs = Math.min(Math.max(1, Math.round(info.durationMs)), active.question.maxDurationMs)
    this.patch(id, { state, durationMs: hasAudio ? durationMs : null })
    if (hasAudio) active.uploader.stop(durationMs)
    else {
      active.uploader.dispose()
      this.uploaders.delete(id)
      if (view.recording) void this.api.discard(view.recording.id).catch(() => undefined)
    }
    this.sync(id)
  }

  stop() {
    const active = this.active
    if (!active) return
    this.dispatch(active.question.id, { type: 'STOP', reason: 'user' })
    active.recorder.stop('user')
  }

  pause() {
    const active = this.active
    if (!active || !this.pausable()) return
    this.dispatch(active.question.id, { type: 'PAUSE' })
    active.recorder.pause()
  }

  resume() {
    const active = this.active
    if (!active) return
    this.dispatch(active.question.id, { type: 'RESUME' })
    active.recorder.resume()
  }

  /** Recorded milliseconds of the running take, else the length of the last one. */
  elapsedMs(id: string): number {
    if (this.active?.question.id === id) return this.active.recorder.elapsedMs()
    return this.snapshot.takes[id]?.durationMs ?? 0
  }

  /** The page went to the background while recording (phones may stop the recording then). */
  markBackgrounded() {
    if (this.active) this.patch(this.active.question.id, { backgrounded: true })
  }

  /* ---------- upload state into the machine ---------- */

  private sync(id: string) {
    const uploader = this.uploaders.get(id)
    if (!uploader) return
    const u = uploader.getState()
    const view = this.take(id)
    this.patch(id, { upload: u })
    const phase = this.take(id).state.phase
    if (phase === 'uploading' && u.phase === 'done' && u.recording) {
      this.dispatch(id, { type: 'UPLOADED' })
      const incomplete = u.recording.status === 'INTERRUPTED'
      this.patch(id, { recording: u.recording, incomplete, durationMs: u.recording.duration_ms ?? view.durationMs })
      this.options.onSaved?.(id, true)
    } else if (phase === 'uploading' && (u.phase === 'failed' || u.phase === 'blocked')) {
      this.dispatch(id, { type: 'UPLOAD_FAILED' })
    } else if (phase === 'failed' && u.phase !== 'failed' && u.phase !== 'blocked') {
      this.dispatch(id, { type: 'RETRY' })
    }
  }

  /** Retry Upload: continue from what the server already holds. */
  retry(id: string) {
    void this.uploaders.get(id)?.retry()
  }

  /** Record again: drops the old take (when the mode allows more than one) and makes the question ready for a new one. */
  async rerecord(id: string) {
    const view = this.take(id)
    if (view.state.phase !== 'uploaded' && view.state.phase !== 'failed' && view.state.phase !== 'interrupted') return
    const max = this.snapshot.meta?.max_takes ?? 1
    if (view.takeNo >= max) {
      this.patch(id, { problem: 'take_limit' })
      return
    }
    if (view.recording && max > 1) {
      try {
        await this.api.discard(view.recording.id)
      } catch (error) {
        if (!isApiError(error) || error.status !== 404) {
          this.patch(id, { problem: 'discard_failed' })
          return
        }
      }
    }
    this.uploaders.get(id)?.dispose()
    this.uploaders.delete(id)
    this.options.onSaved?.(id, false)
    this.patch(id, { state: recorderReducer(this.take(id).state, { type: 'RERECORD' }), recording: null, upload: null, durationMs: null, incomplete: false, problem: null })
  }

  /* ---------- leaving ---------- */

  /** Something is recording or not yet safe on the server: closing the page would lose audio. */
  hasUnsaved(): boolean {
    return Object.values(this.snapshot.takes).some((t) => isUnsaved(t.state.phase)) || this.active !== null
  }

  /** Waits (up to `timeoutMs`) until every take is saved. False when one failed or the time ran out. */
  flush(timeoutMs: number): Promise<boolean> {
    const settled = () => {
      const takes = Object.values(this.snapshot.takes)
      if (takes.some((t) => t.state.phase === 'failed')) return 'failed' as const
      return takes.some((t) => t.state.phase === 'recording' || t.state.phase === 'paused' || t.state.phase === 'stopping' || t.state.phase === 'uploading') ? 'busy' : 'saved'
    }
    return new Promise<boolean>((resolve) => {
      const check = () => {
        const s = settled()
        if (s === 'busy') return
        cleanup()
        resolve(s === 'saved')
      }
      const timer = setTimeout(() => {
        cleanup()
        resolve(false)
      }, timeoutMs)
      const unsubscribe = this.subscribe(check)
      const cleanup = () => {
        clearTimeout(timer)
        unsubscribe()
      }
      check()
    })
  }

  /** The browser is online again: every waiting upload goes on. */
  notifyOnline() {
    this.uploaders.forEach((u) => u.notifyOnline())
  }

  /**
   * The page is done with the microphone (unmount, navigation): the recorder is stopped, its tracks are stopped and the
   * microphone opened for preparation is closed. What was recorded still uploads and is finalized in the background.
   */
  release() {
    this.disarm()
    if (this.active) this.active.recorder.stop('interrupted')
  }
}
