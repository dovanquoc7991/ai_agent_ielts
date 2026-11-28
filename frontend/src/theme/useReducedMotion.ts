import { useEffect, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

const read = () =>
  (typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches) ||
  document.documentElement.classList.contains('force-reduced-motion') ||
  document.querySelector('.force-reduced-motion') !== null

/** True when the OS asks for reduced motion or the gallery override is active. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(read)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(QUERY)
    const update = () => setReduced(read())
    mql.addEventListener('change', update)
    const obs = new MutationObserver(update)
    obs.observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true })
    return () => {
      mql.removeEventListener('change', update)
      obs.disconnect()
    }
  }, [])
  return reduced
}
