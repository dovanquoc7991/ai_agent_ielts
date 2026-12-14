import { createContext, useContext, useLayoutEffect, type MouseEvent } from 'react'

/** Shortest and longest time the loading screen stays up. `minMs: 0` turns it off (the test default). */
export const loaderTiming = { minMs: 3000, maxMs: 12000 }

export interface LoaderApi {
  /** True while the loading screen is up. */
  covering: boolean
  /** Puts the screen up (no-op when it already is: the animation does not restart). */
  play: () => void
  /** Takes it down at once, e.g. when starting a game failed. */
  hide: () => void
  /** Keeps the screen up past the minimum time until the returned release is called. */
  hold: () => () => void
}

const noop = () => {}

export const LoaderContext = createContext<LoaderApi>({ covering: false, play: noop, hide: noop, hold: () => noop })

export const useLoader = () => useContext(LoaderContext)

/** Holds the screen while `active` and this component is mounted. */
export function useLoaderHold(active: boolean) {
  const { hold } = useLoader()
  useLayoutEffect(() => (active ? hold() : undefined), [active, hold])
}

/** Click handler for the ways out of a result screen. A click that opens a new tab leaves this page as it is. */
export function useExitLoader() {
  const { play } = useLoader()
  return (e?: MouseEvent) => {
    if (!e || !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) play()
  }
}
