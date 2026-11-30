import { useCallback, useEffect, useState } from 'react'
import { useReducedMotion } from '../../theme/useReducedMotion'

interface Options {
  count: number
  interval: number
}

/**
 * State for an auto-rotating carousel.
 * - Rotation is on, except under reduced motion and after `stop()`. There is no Pause/Play control (accepted
 *   WCAG 2.2.2 trade-off, see docs/design-system/README.md): the timer is held while a mouse pointer is
 *   over the carousel, while focus is inside it and while the tab is hidden. `stop()` ends rotation
 *   for the lifetime of the carousel (a touch or pen user tapped or swiped it).
 * - Manual navigation restarts the timer, so the chosen slide gets the full interval.
 * - `manual` is true after a manual change (until the next automatic one), for the live region.
 * - `moved` is true once the slide has changed at least once (the first slide does not animate in on load).
 */
export function useCarousel({ count, interval }: Options) {
  const reduced = useReducedMotion()
  const [index, setIndex] = useState(0)
  // Bumped by every manual change so the timer restarts even when the index does not change.
  const [nav, setNav] = useState({ manual: false, seq: 0, moved: false })
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [stopped, setStopped] = useState(false)
  const [docHidden, setDocHidden] = useState(() => typeof document !== 'undefined' && document.hidden)

  const playing = !reduced && count > 1 && !stopped
  const running = playing && !hovered && !focused && !docHidden

  useEffect(() => {
    const onVis = () => setDocHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // A fresh timer per slide (and per manual change), so every slide gets the full interval.
  useEffect(() => {
    if (!running) return
    const id = window.setTimeout(() => {
      setIndex((i) => (i + 1) % count)
      setNav((n) => ({ manual: false, seq: n.seq, moved: true }))
    }, interval)
    return () => window.clearTimeout(id)
  }, [running, index, nav.seq, count, interval])

  /** Manual navigation: moves and restarts the timer. */
  const goTo = useCallback(
    (i: number) => {
      setIndex(((i % count) + count) % count)
      setNav((n) => ({ manual: true, seq: n.seq + 1, moved: true }))
    },
    [count],
  )
  const next = useCallback(() => goTo(index + 1), [goTo, index])
  const prev = useCallback(() => goTo(index - 1), [goTo, index])

  const stop = useCallback(() => setStopped(true), [])

  return { index, manual: nav.manual, moved: nav.moved, goTo, next, prev, setHovered, setFocused, stop }
}
