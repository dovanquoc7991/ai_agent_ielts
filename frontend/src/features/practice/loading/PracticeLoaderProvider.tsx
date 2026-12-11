import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { LoaderContext, loaderTiming } from './loaderContext'
import { PracticeLoader } from './PracticeLoader'

/** Owns the one loading screen of the practice activities. It sits above the routes, so it survives a page change. */
export function PracticeLoaderProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [elapsed, setElapsed] = useState(false)
  const [holds, setHolds] = useState(0)

  const play = useCallback(() => {
    if (loaderTiming.minMs > 0) setOpen(true)
  }, [])
  const hide = useCallback(() => setOpen(false), [])
  const hold = useCallback(() => {
    setHolds((n) => n + 1)
    return () => setHolds((n) => n - 1)
  }, [])

  useEffect(() => {
    if (!open) return
    const min = window.setTimeout(() => setElapsed(true), loaderTiming.minMs)
    // A request that hangs must not trap the learner behind the screen.
    const max = window.setTimeout(() => setOpen(false), loaderTiming.maxMs)
    return () => {
      window.clearTimeout(min)
      window.clearTimeout(max)
      setElapsed(false)
    }
  }, [open])

  if (open && elapsed && holds === 0) setOpen(false)

  const api = useMemo(() => ({ covering: open, play, hide, hold }), [open, play, hide, hold])
  return (
    <LoaderContext.Provider value={api}>
      {children}
      {open && <PracticeLoader />}
    </LoaderContext.Provider>
  )
}
