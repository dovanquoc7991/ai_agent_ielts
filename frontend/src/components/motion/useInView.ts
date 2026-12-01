import { useEffect, useState, type RefObject } from 'react'

/** True while the element intersects the viewport. Always true when IntersectionObserver is missing. */
export function useInView(ref: RefObject<Element | null>, threshold = 0): boolean {
  const supported = typeof IntersectionObserver !== 'undefined'
  const [inView, setInView] = useState(!supported)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, threshold])
  return inView
}

/**
 * True from the first time `inView` is true, and then for good: keys one-time entrances (data-seen)
 * while loops keep following `inView`.
 */
export function useSeenOnce(inView: boolean): boolean {
  const [seen, setSeen] = useState(inView)
  // Adjusting state during render (React's documented pattern), so no extra effect pass.
  if (inView && !seen) setSeen(true)
  return seen
}
