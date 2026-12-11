import { useEffect, useRef } from 'react'

interface Speaker {
  supported: boolean
  speak: (text: string) => void
}

/**
 * Says the word each time a new card appears, when the learner's pronunciation sound is on. Browsers only allow speech
 * after the page has had a click or key press, which the learner's way here (or the first answer) normally provides.
 */
export function useSpeakOnNewCard(cardKey: string, term: string | null, enabled: boolean, speech: Speaker) {
  const interacted = useRef(typeof navigator !== 'undefined' && navigator.userActivation?.hasBeenActive === true)
  useEffect(() => {
    const mark = () => {
      interacted.current = true
    }
    window.addEventListener('pointerdown', mark)
    window.addEventListener('keydown', mark)
    return () => {
      window.removeEventListener('pointerdown', mark)
      window.removeEventListener('keydown', mark)
    }
  }, [])
  useEffect(() => {
    if (!term || !enabled || !interacted.current || !speech.supported) return
    // A short delay, cancelled on cleanup: when the page mounts twice in a row (React Strict Mode, or the first visit
    // swapping the loading view for the cards) only the last mount says the word, so it is never read twice.
    const timer = window.setTimeout(() => speech.speak(term), 120)
    return () => window.clearTimeout(timer)
    // Only a new card says its word, not a change of voice settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey])
}
