import { useSyncExternalStore } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

const read = () =>
  (typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches) ||
  document.documentElement.classList.contains('force-reduced-motion') ||
  document.querySelector('.force-reduced-motion') !== null

/*
 * One shared subscription (media query + a single MutationObserver) for every hook instance,
 * set up with the first subscriber and torn down with the last.
 */
const listeners = new Set<() => void>()
let current = false
let teardown: (() => void) | null = null

function subscribe(listener: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {}
  listeners.add(listener)
  if (!teardown) {
    const mql = window.matchMedia(QUERY)
    const update = () => {
      current = read()
      listeners.forEach((l) => l())
    }
    current = read()
    mql.addEventListener('change', update)
    // <html> itself (checked by read()) and every descendant, including <body>.
    const obs = new MutationObserver(update)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'], subtree: true })
    teardown = () => {
      mql.removeEventListener('change', update)
      obs.disconnect()
    }
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && teardown) {
      teardown()
      teardown = null
    }
  }
}

const getSnapshot = () => (teardown ? current : read())

/** True when the OS asks for reduced motion or the gallery override is active. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot)
}
