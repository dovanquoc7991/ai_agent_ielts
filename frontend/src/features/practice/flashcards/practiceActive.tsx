import { createContext, useContext, useEffect, type Dispatch, type SetStateAction } from 'react'

export interface PracticeProgress {
  /** Cards finished, of `total`; `n` is the card shown now. */
  finished: number
  total: number
  n: number
  /** Heart practice: a marker at this many right answers, and leaving asks only after the first answer. */
  heart?: { need: number; answered: boolean }
}

/** Lets the practice shell show the round's progress and know a round is under way (leaving then asks first). */
export const PracticeProgressContext = createContext<Dispatch<SetStateAction<PracticeProgress | null>> | null>(null)

/** Reports the round's progress to the shell while mounted; pass null once the round is over. */
export function usePracticeProgress(finished: number, total: number, n: number, active: boolean, heart?: PracticeProgress['heart']) {
  const set = useContext(PracticeProgressContext)
  useEffect(() => {
    set?.(active ? { finished, total, n, ...(heart ? { heart } : {}) } : null)
  }, [set, active, finished, total, n, heart])
  useEffect(() => () => set?.(null), [set])
}

/** Lets a result screen tell the shell it is showing, so leaving from there goes through the loading screen. */
export const ResultScreenContext = createContext<((shown: boolean) => void) | null>(null)

export function useResultScreen() {
  const set = useContext(ResultScreenContext)
  useEffect(() => {
    set?.(true)
    return () => set?.(false)
  }, [set])
}
