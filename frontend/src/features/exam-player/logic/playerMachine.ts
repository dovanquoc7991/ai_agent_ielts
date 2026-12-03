import type { AutosaveState } from './autosave'

/**
 * Player state machine (EXAM_PLAYER_UI_SPEC 11.1) as a pure reducer. The phase says where the candidate is in the
 * attempt; the connection and the save indicator are derived from the autosave state and the browser's online flag.
 * The server stays the source of truth: `expired` and `submitted` come from server answers, never from the client clock alone.
 */

export type Phase =
  | 'initializing'
  | 'in_progress'
  | 'reviewing'
  | 'submitting'
  | 'submitted'
  | 'expired'
  | 'abandoned'
  /** The server refused a write with attempt_closed: it ended elsewhere (submitted, expired or abandoned); the outcome is being looked up. */
  | 'closed'

export type SubmitFailure = 'network' | 'server' | 'not_applied'

export interface PlayerState {
  phase: Phase
  /** Another window resumed this attempt: writing stops until the candidate chooses to continue here. */
  takenOver: boolean
  browserOnline: boolean
  save: Pick<AutosaveState, 'status' | 'pending' | 'failures' | 'lastError' | 'rejected'>
  submitFailure: SubmitFailure | null
  /** The server refuses these writes for good (401, 403, 404, a malformed batch): saving is stopped and the candidate must reload. */
  writesRefused: boolean
  /** Notice "We restored your answers" after a reload with saved answers. */
  restored: boolean
  /** One-shot "Connection restored" notice. */
  reconnected: boolean
}

export type PlayerEvent =
  | { type: 'LOADED'; restored: boolean }
  | { type: 'LOAD_ENDED'; outcome: 'submitted' | 'expired' | 'abandoned' }
  | { type: 'OPEN_REVIEW' }
  | { type: 'CLOSE_REVIEW' }
  | { type: 'SUBMIT_START' }
  | { type: 'SUBMIT_FAILED'; failure: SubmitFailure }
  | { type: 'SUBMIT_DONE' }
  | { type: 'EXPIRED' }
  | { type: 'TAKEN_OVER' }
  | { type: 'CONTINUE_HERE' }
  | { type: 'SAVE'; autosave: AutosaveState }
  | { type: 'BROWSER_ONLINE' }
  | { type: 'BROWSER_OFFLINE' }
  | { type: 'DISMISS_NOTICES' }

export const initialPlayerState = (browserOnline = true): PlayerState => ({
  phase: 'initializing',
  takenOver: false,
  browserOnline,
  save: { status: 'idle', pending: 0, failures: 0, lastError: null, rejected: 0 },
  submitFailure: null,
  writesRefused: false,
  restored: false,
  reconnected: false,
})

const ACTIVE: Phase[] = ['in_progress', 'reviewing', 'submitting']
const isActive = (p: Phase) => ACTIVE.includes(p)

export type Connection = 'online' | 'offline' | 'reconnecting'

/** Offline = the browser says so or saves keep failing with no answer from the server; reconnecting = a retry is in flight. */
export function connectionOf(s: PlayerState): Connection {
  const failing = s.save.failures > 0 && s.save.lastError === 'network'
  if (!s.browserOnline || failing) return s.save.status === 'saving' ? 'reconnecting' : 'offline'
  return 'online'
}

export type SaveIndicator = 'saved' | 'saving' | 'retrying' | 'failed'

/** Failed after this many consecutive failures (spec: about 3 attempts). */
export const FAILED_AFTER = 3

export function saveIndicatorOf(s: PlayerState): SaveIndicator {
  if (s.writesRefused || s.save.failures >= FAILED_AFTER) return 'failed'
  if (s.save.failures > 0) return 'retrying'
  if (s.save.status === 'saving' || s.save.pending > 0) return 'saving'
  return 'saved'
}

export function playerReducer(state: PlayerState, event: PlayerEvent): PlayerState {
  switch (event.type) {
    case 'LOADED':
      return { ...state, phase: 'in_progress', restored: event.restored }
    case 'LOAD_ENDED':
      return { ...state, phase: event.outcome }
    case 'OPEN_REVIEW':
      return state.phase === 'in_progress' ? { ...state, phase: 'reviewing' } : state
    case 'CLOSE_REVIEW':
      return state.phase === 'reviewing' ? { ...state, phase: 'in_progress' } : state
    case 'SUBMIT_START':
      return state.phase === 'in_progress' || state.phase === 'reviewing'
        ? { ...state, phase: 'submitting', submitFailure: null }
        : state
    case 'SUBMIT_FAILED':
      return state.phase === 'submitting' ? { ...state, phase: 'reviewing', submitFailure: event.failure } : state
    case 'SUBMIT_DONE':
      return state.phase === 'submitted' ? state : { ...state, phase: 'submitted', submitFailure: null }
    case 'EXPIRED':
      return isActive(state.phase) ? { ...state, phase: 'expired' } : state
    case 'TAKEN_OVER':
      return isActive(state.phase) ? { ...state, takenOver: true } : state
    case 'CONTINUE_HERE':
      return { ...state, takenOver: false }
    case 'BROWSER_ONLINE':
      return { ...state, browserOnline: true }
    case 'BROWSER_OFFLINE':
      return { ...state, browserOnline: false }
    case 'DISMISS_NOTICES':
      return { ...state, restored: false, reconnected: false }
    case 'SAVE': {
      const a = event.autosave
      const next: PlayerState = {
        ...state,
        save: { status: a.status, pending: a.pending, failures: a.failures, lastError: a.lastError, rejected: a.rejected },
      }
      next.writesRefused = a.blocked === 'rejected'
      // A recovered connection is announced once.
      if (state.save.failures > 0 && a.failures === 0 && a.status !== 'blocked') next.reconnected = true
      if (a.blocked === 'taken_over' && isActive(state.phase)) next.takenOver = true
      if (a.blocked === 'expired' && isActive(state.phase)) next.phase = 'expired'
      // The attempt was closed elsewhere (submitted in another tab, or abandoned by a newer start).
      if (a.blocked === 'closed' && isActive(state.phase)) next.phase = 'closed'
      return next
    }
  }
}
