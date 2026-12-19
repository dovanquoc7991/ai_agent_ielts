import { vi } from 'vitest'
import { ApiError, type CreateRecordingBody, type Recording, type RecordingListMeta, type UploadLimits } from '../api'
import type { CaptureEnv } from '../features/speaking/capture'
import type { SpeakingApi } from '../features/speaking/controller'

/** Browser fakes for the Speaking recorder: a MediaRecorder, a microphone stream and a ready-made API. No real device is touched. */

export interface FakeTrack {
  stopped: boolean
  onended: (() => void) | null
  stop(): void
}

export function makeTrack(): FakeTrack {
  const track: FakeTrack = {
    stopped: false,
    onended: null,
    stop() {
      track.stopped = true
    },
  }
  return track
}

export interface FakeStream {
  tracks: FakeTrack[]
  getTracks(): FakeTrack[]
  getAudioTracks(): FakeTrack[]
}

export function makeStream(): FakeStream {
  const tracks = [makeTrack()]
  return { tracks, getTracks: () => tracks, getAudioTracks: () => tracks }
}

export class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = []
  static supported = new Set<string>(['audio/webm;codecs=opus'])
  /** The type of a recorder made without a `mimeType` option (the browser default). */
  static defaultType = ''

  static isTypeSupported(type: string): boolean {
    return FakeMediaRecorder.supported.has(type)
  }

  static reset() {
    FakeMediaRecorder.instances = []
    FakeMediaRecorder.supported = new Set(['audio/webm;codecs=opus'])
    FakeMediaRecorder.defaultType = ''
  }

  state: 'inactive' | 'recording' | 'paused' = 'inactive'
  mimeType: string
  timeslice = 0
  ondataavailable: ((event: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  onerror: (() => void) | null = null
  readonly stream: unknown

  constructor(stream: unknown, options?: { mimeType?: string }) {
    this.stream = stream
    this.mimeType = options?.mimeType ?? FakeMediaRecorder.defaultType
    FakeMediaRecorder.instances.push(this)
  }

  start(timeslice?: number) {
    this.state = 'recording'
    this.timeslice = timeslice ?? 0
  }
  pause() {
    this.state = 'paused'
  }
  resume() {
    this.state = 'recording'
  }
  stop() {
    if (this.state === 'inactive') return
    this.state = 'inactive'
    this.onstop?.()
  }

  /** A chunk of the stream, as `timeslice` would deliver it. */
  emit(text: string) {
    this.ondataavailable?.({ data: new Blob([text], { type: this.mimeType }) })
  }

  static last(): FakeMediaRecorder {
    return FakeMediaRecorder.instances[FakeMediaRecorder.instances.length - 1]
  }
}

export interface FakeMic {
  env: CaptureEnv
  getUserMedia: ReturnType<typeof vi.fn>
  streams: FakeStream[]
}

/** A capture environment whose getUserMedia hands out fresh fake streams (or rejects with `failWith`). */
export function makeEnv(opts: { failWith?: string; recorder?: boolean; secure?: boolean } = {}): FakeMic {
  const streams: FakeStream[] = []
  const getUserMedia = vi.fn(async () => {
    if (opts.failWith) throw Object.assign(new Error(opts.failWith), { name: opts.failWith })
    const stream = makeStream()
    streams.push(stream)
    return stream as unknown as MediaStream
  })
  return {
    getUserMedia,
    streams,
    env: {
      mediaDevices: { getUserMedia },
      MediaRecorderCtor: opts.recorder === false ? undefined : (FakeMediaRecorder as unknown as typeof MediaRecorder),
      isSecureContext: opts.secure ?? true,
    },
  }
}

export const NOW = '2026-12-18T10:00:00+00:00'

export const makeRecording = (over: Partial<Recording> = {}): Recording => ({
  id: 'REC1',
  question_id: 'SQ1',
  take_no: 1,
  status: 'RECORDING',
  mime_type: 'audio/webm;codecs=opus',
  duration_ms: null,
  size_bytes: null,
  segment_count: null,
  received_seqs: [],
  next_seq: 0,
  locked: false,
  upload_deadline_at: null,
  can_play: false,
  created_at: NOW,
  finalized_at: null,
  ...over,
})

export const LIMITS: UploadLimits = { timeslice_ms: 5000, segment_max_bytes: 262144, max_segments: 150, max_duration_ms: 300000, max_total_bytes: 26214400 }
export const META: RecordingListMeta = { max_takes: 3, playback_allowed: true, pausable: false, segment_max_bytes: 262144 }

export const apiError = (status: number, reason?: string, extra: { data?: unknown; code?: string } = {}) =>
  new ApiError({ message: reason ?? 'error', code: extra.code ?? (status === 0 ? 'network_error' : 'conflict'), status, reason, data: extra.data })

/** A SpeakingApi that behaves like a healthy server; every method is a spy. */
export function makeApi(over: Partial<SpeakingApi> = {}) {
  let takeNo = 0
  const api = {
    list: vi.fn(async () => ({ data: [] as Recording[], meta: META })),
    create: vi.fn(async (_attemptId: string, body: CreateRecordingBody) => ({
      recording: makeRecording({ id: `REC${++takeNo}`, take_no: takeNo, question_id: body.question_id, mime_type: body.mime_type }),
      upload: LIMITS,
    })),
    put: vi.fn(async (_id: string, _seq: number, _bytes: Blob, _type: string, _sha?: string) => ({})),
    finalize: vi.fn(async (id: string, body: { duration_ms: number; segment_count: number }) =>
      makeRecording({ id, status: 'COMPLETE', duration_ms: body.duration_ms, segment_count: body.segment_count, can_play: true, finalized_at: NOW }),
    ),
    get: vi.fn(async (id: string) => makeRecording({ id })),
    discard: vi.fn(async () => undefined),
  }
  return Object.assign(api, over) as typeof api
}
