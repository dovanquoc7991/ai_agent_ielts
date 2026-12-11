import { useLayoutEffect, useState, type ReactNode } from 'react'
import { useLoader, useLoaderHold } from './loaderContext'

/**
 * Shows the loading screen, and mounts its children only once that screen is gone, so a game's sound and timers do
 * not start behind it. Give it a new `key` for each new round. `skip` mounts the children straight away.
 */
export function AfterLoader({ pending = false, skip = false, children }: { pending?: boolean; skip?: boolean; children: ReactNode }) {
  const { play, covering } = useLoader()
  const [step, setStep] = useState<'new' | 'waiting' | 'in'>(skip ? 'in' : 'new')
  useLoaderHold(pending && !skip)
  useLayoutEffect(() => {
    if (step !== 'new') return
    play()
    setStep('waiting')
  }, [step, play])
  if (step === 'waiting' && !covering) setStep('in')
  return step === 'in' ? children : null
}
