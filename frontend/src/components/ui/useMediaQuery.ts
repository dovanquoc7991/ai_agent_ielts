import { useEffect, useState } from 'react'

export function useMediaQuery(query: string): boolean {
  const get = () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  const [matches, setMatches] = useState(get)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(query)
    const update = () => setMatches(mql.matches)
    update()
    mql.addEventListener('change', update)
    return () => mql.removeEventListener('change', update)
  }, [query])
  return matches
}

export type Breakpoint = 'mobile' | 'tablet' | 'desktop'

/** mobile < 640, tablet 640 to 1023, desktop >= 1024 (mobile when matchMedia is unavailable). */
export function useBreakpoint(): Breakpoint {
  const tablet = useMediaQuery('(min-width: 640px)')
  const desktop = useMediaQuery('(min-width: 1024px)')
  return desktop ? 'desktop' : tablet ? 'tablet' : 'mobile'
}

/** A phone held upright. The same query is used by the styles for it. */
export const PHONE_PORTRAIT_QUERY = '(orientation: portrait) and (max-width: 599px)'
