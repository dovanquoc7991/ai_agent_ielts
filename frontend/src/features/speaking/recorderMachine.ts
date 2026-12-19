/**
 * The recorder state machine (pure). The same reducer drives the microphone check (idle, requesting, ready, denied,
 * no_device, unsupported, insecure) and one take (ready, recording, paused, stopping, uploading, uploaded, failed,
 * interrupted). Pause exists only when the exam mode allows it (`pausable`). An event that does not fit the current phase
 * leaves the state unchanged, so a late callback can never move a take backwards.
 */

export type RecorderPhase =
  | 'idle'
  | 'requesting'
  | 'ready'
  | 'recording'
  | 'paused'
  | 'stopping'
  | 'uploading'
  | 'uploaded'
  | 'failed'
  /** A take from an earlier visit whose recording could not be finished (the audio is gone from this browser). */
  | 'interrupted'
  | 'denied'
  | 'no_device'
  | 'unsupported'
  | 'insecure'

/** Why capture ended: the student pressed Stop, the time limit was reached, the microphone went away, or the browser stopped it. */
export type StopReason = 'user' | 'limit' | 'device_lost' | 'interrupted'

export interface RecorderState {
  phase: RecorderPhase
  pausable: boolean
  stopReason: StopReason | null
}

export type RecorderEvent =
  | { type: 'REQUEST' }
  | { type: 'GRANTED' }
  | { type: 'DENIED' }
  | { type: 'NO_DEVICE' }
  | { type: 'UNSUPPORTED' }
  | { type: 'INSECURE' }
  | { type: 'START' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'STOP'; reason?: StopReason }
  /** The recorder has stopped and delivered its last data; `hasAudio` says whether anything was captured. */
  | { type: 'STOPPED'; hasAudio: boolean }
  | { type: 'UPLOADED' }
  | { type: 'UPLOAD_FAILED' }
  | { type: 'RETRY' }
  /** Back to ready for another take (Record again). */
  | { type: 'RERECORD' }
  | { type: 'INTERRUPTED_TAKE' }
  /** The page is done with the microphone (unmount, navigation). */
  | { type: 'RELEASE' }

export const initialRecorderState = (pausable = false, phase: RecorderPhase = 'idle'): RecorderState => ({ phase, pausable, stopReason: null })

const to = (state: RecorderState, phase: RecorderPhase, patch: Partial<RecorderState> = {}): RecorderState => ({ ...state, phase, ...patch })

export function recorderReducer(state: RecorderState, event: RecorderEvent): RecorderState {
  const { phase } = state
  switch (event.type) {
    case 'REQUEST':
      return phase === 'idle' || phase === 'denied' || phase === 'no_device' ? to(state, 'requesting') : state
    case 'GRANTED':
      return phase === 'requesting' ? to(state, 'ready') : state
    // A microphone that worked at the check can still be refused later (permission revoked, device unplugged).
    case 'DENIED':
      return phase === 'requesting' || phase === 'ready' ? to(state, 'denied') : state
    case 'NO_DEVICE':
      return phase === 'requesting' || phase === 'ready' ? to(state, 'no_device') : state
    case 'UNSUPPORTED':
      return phase === 'idle' || phase === 'requesting' || phase === 'ready' ? to(state, 'unsupported') : state
    case 'INSECURE':
      return phase === 'idle' || phase === 'requesting' || phase === 'ready' ? to(state, 'insecure') : state
    case 'START':
      return phase === 'ready' ? to(state, 'recording', { stopReason: null }) : state
    case 'PAUSE':
      return phase === 'recording' && state.pausable ? to(state, 'paused') : state
    case 'RESUME':
      return phase === 'paused' ? to(state, 'recording') : state
    case 'STOP':
      return phase === 'recording' || phase === 'paused' ? to(state, 'stopping', { stopReason: event.reason ?? 'user' }) : state
    case 'STOPPED':
      // A recorder that ended by itself (device lost, browser) goes straight here from recording.
      if (phase === 'recording' || phase === 'paused') return to(state, event.hasAudio ? 'uploading' : 'ready', { stopReason: state.stopReason ?? 'interrupted' })
      return phase === 'stopping' ? to(state, event.hasAudio ? 'uploading' : 'ready') : state
    case 'UPLOADED':
      return phase === 'uploading' ? to(state, 'uploaded') : state
    case 'UPLOAD_FAILED':
      return phase === 'uploading' ? to(state, 'failed') : state
    case 'RETRY':
      return phase === 'failed' ? to(state, 'uploading') : state
    case 'RERECORD':
      return phase === 'uploaded' || phase === 'failed' || phase === 'interrupted' ? to(state, 'ready', { stopReason: null }) : state
    case 'INTERRUPTED_TAKE':
      return phase === 'ready' || phase === 'idle' ? to(state, 'interrupted') : state
    case 'RELEASE':
      return phase === 'recording' || phase === 'paused' || phase === 'stopping' || phase === 'uploading' || phase === 'uploaded' || phase === 'failed' || phase === 'interrupted'
        ? state
        : to(state, 'idle')
  }
}

/** The take is capturing or its audio is not yet safe on the server: leaving the page would lose something. */
export const isUnsaved = (phase: RecorderPhase): boolean =>
  phase === 'recording' || phase === 'paused' || phase === 'stopping' || phase === 'uploading' || phase === 'failed'

/** The microphone is open (the recording indicator must be on). */
export const isCapturing = (phase: RecorderPhase): boolean => phase === 'recording' || phase === 'paused'
