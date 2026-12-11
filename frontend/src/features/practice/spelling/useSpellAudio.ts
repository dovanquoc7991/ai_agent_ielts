import { useCallback, useEffect, useRef, useState } from 'react'
import type { SpellItem, VocabAccent } from '../../../api'
import { playUtterances, type SpellPlayback } from '../../vocabulary/spellAudio'
import type { SpeechSource } from '../../vocabulary/speech'

export type AudioState = 'idle' | 'playing' | 'ended' | 'error'

/** One voice at a time; playback stops when the item changes or the page closes. */
export function useSpellAudio(source: SpeechSource, accent: VocabAccent, rate: number) {
  const [state, setState] = useState<AudioState>('idle')
  const current = useRef<SpellPlayback | null>(null)
  const stop = useCallback(() => {
    current.current?.cancel()
    current.current = null
    setState('idle')
  }, [])
  useEffect(() => () => current.current?.cancel(), [])
  const play = useCallback(
    (item: SpellItem, slow: boolean) => {
      current.current?.cancel()
      current.current = playUtterances(source, item.utterances, { accent, rate, slow, onState: setState })
    },
    [source, accent, rate],
  )
  return { supported: source.supported(), state, play, stop }
}
