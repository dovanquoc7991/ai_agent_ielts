import { useCallback, useEffect, useMemo, useState } from 'react'
import type { VocabAccent } from '../../api'
import { createBrowserSpeechSource, type SpeechState } from './speech'

/** React binding of the browser SpeechSource: one voice at a time, stopped on unmount. */
export function useSpeech(accent: VocabAccent, rate: number) {
  const speech = useMemo(() => createBrowserSpeechSource(), [])
  const [state, setState] = useState<SpeechState>('idle')
  useEffect(() => () => speech.stop(), [speech])
  const speak = useCallback(
    (text: string) => {
      if (speech.supported()) speech.play({ text, accent, rate }, setState)
      else setState('error')
    },
    [speech, accent, rate],
  )
  return { supported: speech.supported(), state, speak, stop: () => speech.stop() }
}
