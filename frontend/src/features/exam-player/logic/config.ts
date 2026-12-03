import type { AttemptConfig } from '../../../api'

/**
 * Behaviour flags of a running attempt, resolved from the config snapshot the API returns. Components read these
 * flags and never the mode name. A missing value resolves to the strictest safe one (no replay, no pause, no
 * feedback, no flagging). DOM-free so a mobile client can reuse it.
 */
export interface PlayerFlags {
  timer: { countdown: boolean }
  navigation: { allowPrevious: boolean; returnToPreviousSection: boolean }
  review: { allowFlag: boolean }
  feedback: { mode: 'immediate' | 'after_submit' | 'none'; explanations: boolean }
  audio: { replayAllowed: boolean; pauseAllowed: boolean; seekAllowed: boolean }
  /** `graceSeconds`: the server still accepts writes this long after the deadline. */
  autosave: { intervalMs: number; graceSeconds: number }
}

export const DEFAULT_GRACE_SECONDS = 10
export const DEFAULT_AUTOSAVE_MS = 3000
const MIN_AUTOSAVE_MS = 500
const MAX_AUTOSAVE_MS = 60_000

export function resolveFlags(config: AttemptConfig | null | undefined, hasDeadline: boolean): PlayerFlags {
  const c = config ?? {}
  const forwardOnly = c.navigation?.order === 'forward_only'
  const interval = c.autosave?.interval_ms
  const pause = c.audio?.pausable === true
  return {
    // A deadline is the only thing the client can count down to; without one the timer zone is omitted.
    timer: { countdown: hasDeadline },
    navigation: {
      allowPrevious: !forwardOnly,
      returnToPreviousSection: c.navigation?.return_to_previous_section === true && !forwardOnly,
    },
    review: { allowFlag: c.review?.flagging === true },
    feedback: {
      mode: c.feedback?.mode ?? 'none',
      explanations: c.feedback?.explanations === true,
    },
    audio: {
      replayAllowed: c.audio?.replay === true,
      pauseAllowed: pause,
      // The contract has no separate seek flag: seeking follows pausing (a mode that cannot pause cannot scrub).
      seekAllowed: pause,
    },
    autosave: {
      intervalMs:
        typeof interval === 'number' && interval >= MIN_AUTOSAVE_MS && interval <= MAX_AUTOSAVE_MS ? interval : DEFAULT_AUTOSAVE_MS,
      graceSeconds:
        typeof c.autosave?.grace_seconds === 'number' && c.autosave.grace_seconds >= 0 && c.autosave.grace_seconds <= 120
          ? c.autosave.grace_seconds
          : DEFAULT_GRACE_SECONDS,
    },
  }
}
