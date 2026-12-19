/** The signed playback URL lives about 90 seconds: it counts as expired a little early, so a seek never hits a dead link. */
export const EXPIRY_SKEW_MS = 5000

export const isPlaybackExpired = (expiresAtMs: number, nowMs: number, skewMs = EXPIRY_SKEW_MS): boolean => nowMs >= expiresAtMs - skewMs
