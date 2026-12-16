import { useEffect } from 'react'
import { useLocation, useNavigationType } from 'react-router'
import { useReducedMotion } from '../../theme/useReducedMotion'

/** How long a panel that renders late (the FAQ waits for its data) is waited for. */
const WAIT_MS = 5000

/** Scrolls to the panel named by the URL hash and moves focus to its heading. */
export function useHashScroll() {
  const { hash, key } = useLocation()
  const reduced = useReducedMotion()
  const type = useNavigationType()
  useEffect(() => {
    const id = hash.slice(1)
    // Back and Forward restore the earlier position; the first load ('default') is also a POP.
    if (!id || (type === 'POP' && key !== 'default')) return
    const go = () => {
      const el = document.getElementById(id)
      if (!el) return false
      el.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
      el.querySelector<HTMLElement>('h1[tabindex], h2[tabindex]')?.focus({ preventScroll: true })
      return true
    }
    if (go()) return
    const observer = new MutationObserver(() => {
      if (go()) observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true })
    const timer = window.setTimeout(() => observer.disconnect(), WAIT_MS)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
    // `key` changes on every navigation, so choosing the same header item again scrolls again.
  }, [hash, key, type, reduced])
}
