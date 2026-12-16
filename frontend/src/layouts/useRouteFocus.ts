import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

/** Moves focus to <main id="main"> after client-side navigation (not on first load). */
export function useRouteFocus() {
  const { pathname, hash } = useLocation()
  const previous = useRef(pathname)
  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    // A home panel link: useHashScroll focuses that panel's heading.
    if (pathname === '/' && hash) return
    // A dialog that opened with the navigation (the auth dialog over the home page) keeps focus.
    if (document.querySelector('dialog[open]')) return
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [pathname, hash])
}
