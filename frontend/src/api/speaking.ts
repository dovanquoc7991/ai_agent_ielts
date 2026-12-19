import { api, request } from './client'

/**
 * Typed calls for the Sprint 11 Speaking recording API (docs/api/API_CONTRACT.md "Speaking recording").
 * A take is uploaded as ordered raw byte slices of one MediaRecorder stream; nothing here ever sees a storage path.
 */

const seg = (v: string | number) => encodeURIComponent(String(v))

/** `reason` values of the Speaking recording endpoints. */
export type SpeakingReason =
  | 'attempt_closed'
  | 'attempt_expired'
  | 'recording_in_progress'
  | 'take_limit_reached'
  | 'out_of_order'
  | 'segment_too_large'
  | 'recording_too_large'
  | 'unsupported_media_type'
  | 'invalid_audio'
  | 'segment_conflict'
  | 'recording_closed'
  | 'recording_locked'
  | 'recording_not_locked'
  | 'recording_not_ready'
  | 'upload_window_closed'
  | 'checksum_mismatch'
  | 'size_mismatch'
  | 'segment_count_mismatch'
  | 'duration_exceeded'
  | 'attempt_audio_limit'
  | 'assembly_failed'
  | 'storage_unavailable'
  | 'segments_missing'
  | 'discard_not_allowed'
  | 'playback_not_allowed'

export type RecordingStatus = 'RECORDING' | 'UPLOADING' | 'ASSEMBLING' | 'COMPLETE' | 'INTERRUPTED' | 'FAILED' | 'DISCARDED' | 'DELETED'

/** The student view of one take. */
export interface Recording {
  id: string
  question_id: string
  take_no: number
  status: RecordingStatus
  mime_type: string
  duration_ms: number | null
  size_bytes: number | null
  segment_count: number | null
  /** Compact inclusive ranges of stored segments. */
  received_seqs: [number, number][]
  /** First segment number not stored yet: the resume point. */
  next_seq: number
  /** The attempt ended. */
  locked: boolean
  upload_deadline_at: string | null
  can_play: boolean
  created_at: string
  finalized_at: string | null
}

export interface UploadLimits {
  timeslice_ms: number
  segment_max_bytes: number
  max_segments: number
  max_duration_ms: number
  max_total_bytes: number
}

export interface RecordingListMeta {
  max_takes: number
  playback_allowed: boolean
  pausable: boolean
  segment_max_bytes?: number
}

export interface CreateRecordingBody {
  question_id: string
  /** Idempotency key: a replay with the same id returns the same take. */
  client_recording_id: string
  mime_type: string
}

export interface RecordingPlayback {
  url: string
  expires_at: string
  mime_type: string
  duration_ms: number | null
}

/** `timing` of a Speaking question in the attempt content. */
export interface SpeakingTiming {
  part: 1 | 2 | 3
  prep_seconds: number
  response_seconds: number
  max_duration_ms: number
}

/** Result of a Speaking question after submit (`data.speaking[]`). */
export const SPEAKING_CRITERIA = ['fluency_coherence', 'lexical_resource', 'grammatical_range', 'pronunciation'] as const
export type SpeakingCriterion = (typeof SPEAKING_CRITERIA)[number]
export type SpeakingCriteria = Record<SpeakingCriterion, number>

export interface SpeakingVerified {
  label: 'VERIFIED'
  band: number
  criteria: SpeakingCriteria
  comment: string | null
  evaluated_at: string | null
}

export interface SpeakingResult {
  question_id: string
  question_type: 'SPEAKING_PART_1' | 'SPEAKING_PART_2' | 'SPEAKING_PART_3'
  part: 1 | 2 | 3
  prompt: string | null
  takes: number
  recording: { id: string; take_no: number; status: RecordingStatus; duration_ms: number | null; can_play: boolean } | null
  incomplete: boolean
  status: 'PENDING' | 'VERIFIED'
  /** Always null: the AI evaluation of audio is not implemented. */
  estimate: null
  verified: SpeakingVerified | null
}

const base = (attemptId: string) => `/api/v1/attempts/${seg(attemptId)}/recordings`

export const listRecordings = (attemptId: string, signal?: AbortSignal) =>
  api.get<{ data: Recording[]; meta: RecordingListMeta }>(base(attemptId), { signal })

export const getRecording = (id: string, signal?: AbortSignal) =>
  api.get<{ data: Recording }>(`/api/v1/recordings/${seg(id)}`, { signal }).then((r) => r.data)

export const createRecording = (attemptId: string, body: CreateRecordingBody, signal?: AbortSignal) =>
  api.post<{ data: Recording & { upload: UploadLimits } }>(base(attemptId), body, { signal }).then((r) => {
    const { upload, ...recording } = r.data
    return { recording: recording as Recording, upload }
  })

/** One slice of the stream as raw bytes (not JSON, not multipart). `seq` is 0-based. */
export const uploadSegment = (id: string, seq: number, bytes: Blob, type: string, sha256?: string, signal?: AbortSignal) =>
  request<{ data: Recording }>(`/api/v1/recordings/${seg(id)}/segments/${seg(seq)}`, {
    method: 'PUT',
    body: bytes,
    headers: { 'Content-Type': type, ...(sha256 ? { 'X-Segment-Sha256': sha256 } : {}) },
    signal,
  }).then((r) => r.data)

export interface FinalizeBody {
  segment_count: number
  total_bytes: number
  duration_ms: number
  sha256?: string
}

export const finalizeRecording = (id: string, body: FinalizeBody, signal?: AbortSignal) =>
  api.post<{ data: Recording }>(`/api/v1/recordings/${seg(id)}/finalize`, body, { signal }).then((r) => r.data)

/** Discards a take before the lock (only when the mode allows more than one take). */
export const discardRecording = (id: string) => api.delete<void>(`/api/v1/recordings/${seg(id)}`)

/** The student's own request to delete the audio of a take after the attempt ended. */
export const deleteRecordingAudio = (id: string) => api.delete<void>(`/api/v1/recordings/${seg(id)}/audio`)

/** A signed URL valid for about 90 seconds: ask again when it has expired. */
export const getRecordingPlayback = (id: string, signal?: AbortSignal) =>
  api.get<{ data: RecordingPlayback }>(`/api/v1/recordings/${seg(id)}/playback`, { signal }).then((r) => r.data)
