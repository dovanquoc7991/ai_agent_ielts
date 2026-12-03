/** State of one part's audio player (set by the player, summarised for the header). DOM-free. */
export type AudioState = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'already_played' | 'entitlement' | 'rate' | 'error'

export type AudioHeaderStatus = 'playing' | 'loading' | 'paused' | 'ended' | 'idle'

/**
 * One status for the header from the players that exist (one per part with audio). Something playing, loading or
 * paused anywhere wins; otherwise the current part decides between finished and not started. Null when no part has audio.
 */
export function audioSummary(states: Record<string, AudioState>, currentKey: string | undefined): AudioHeaderStatus | null {
  const all = Object.values(states)
  if (all.length === 0) return null
  if (all.includes('playing')) return 'playing'
  if (all.includes('loading')) return 'loading'
  if (all.includes('paused')) return 'paused'
  const current = currentKey === undefined ? undefined : states[currentKey]
  return current === 'ended' || current === 'already_played' ? 'ended' : 'idle'
}

export type AudioAction = 'pause' | 'resume' | 'replay' | 'play'

/**
 * What the header's audio button does next, from the state of the part's player and what the config allows; null when
 * there is nothing to do (a play-once recording that is playing, loading or finished, a refused grant).
 */
export function audioAction(state: AudioState | undefined, audio: { pauseAllowed: boolean; replayAllowed: boolean }): AudioAction | null {
  switch (state) {
    case 'playing':
      return audio.pauseAllowed ? 'pause' : null
    case 'paused':
      return 'resume'
    case 'ended':
      return audio.replayAllowed ? 'replay' : null
    case 'idle':
    case 'error':
    case 'rate':
      return 'play'
    default:
      return null
  }
}
