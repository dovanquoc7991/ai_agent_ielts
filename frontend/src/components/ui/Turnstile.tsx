import { forwardRef, useContext, useEffect, useImperativeHandle, useRef } from 'react'
import { useT } from '../../i18n/i18nContext'
import { ThemeContext } from '../../theme/themeContext'

/**
 * Cloudflare Turnstile robot check (ADR-011). The script is loaded at runtime, once, with explicit
 * rendering; no npm package. Without VITE_TURNSTILE_SITE_KEY nothing renders (local dev only: the
 * server must then have no secret either).
 */

export const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface TurnstileRenderOptions {
  sitekey: string
  theme: 'light' | 'dark' | 'auto'
  language: string
  size: 'normal' | 'flexible' | 'compact'
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
}

export interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string | undefined
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

/** The configured public site key, read at call time (tests stub it). Empty or unset: no widget. */
export function turnstileSiteKey(): string | undefined {
  return import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || undefined
}

let loader: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (loader) return loader
  loader = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.onload = () => {
      // Settled: from now on window.turnstile is the cache; without it a later mount tries again.
      loader = null
      if (window.turnstile) resolve(window.turnstile)
      else {
        script.remove()
        reject(new Error('Turnstile did not initialise'))
      }
    }
    script.onerror = () => {
      // Allow a later mount to try again.
      loader = null
      script.remove()
      reject(new Error('Turnstile script failed to load'))
    }
    document.head.appendChild(script)
  })
  return loader
}

/** The flexible widget needs at least 300px; narrower containers (320px phones) get the compact one. */
export const TURNSTILE_FLEXIBLE_MIN = 300

export interface TurnstileHandle {
  /** Clears the current token and shows a fresh challenge (tokens are single use). */
  reset: () => void
}

export interface TurnstileProps {
  /** A new token, or null when it expired, errored or was reset. */
  onToken: (token: string | null) => void
  /** The widget reported an error (network, blocked, etc.); the token is already cleared. */
  onError?: () => void
  /** Id of the wrapper, so an error summary can link to it. */
  id?: string
  className?: string
}

export const Turnstile = forwardRef<TurnstileHandle, TurnstileProps>(function Turnstile(
  { onToken, onError, id, className },
  ref,
) {
  const siteKey = turnstileSiteKey()
  const { locale } = useT()
  // Outside a ThemeProvider (isolated tests) let Cloudflare follow the system.
  const theme = useContext(ThemeContext)?.resolved ?? 'auto'
  const container = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | undefined>(undefined)
  const callbacks = useRef({ onToken, onError })
  useEffect(() => {
    callbacks.current = { onToken, onError }
  })

  useImperativeHandle(
    ref,
    () => ({
      reset() {
        callbacks.current.onToken(null)
        if (widgetId.current !== undefined) window.turnstile?.reset(widgetId.current)
      },
    }),
    [],
  )

  useEffect(() => {
    if (!siteKey) return
    let cancelled = false
    loadTurnstile()
      .then((api) => {
        if (cancelled || !container.current) return
        widgetId.current = api.render(container.current, {
          sitekey: siteKey,
          theme,
          language: locale,
          // Measured on every (re-)render of the widget, e.g. after a theme or language change.
          size: container.current.clientWidth < TURNSTILE_FLEXIBLE_MIN ? 'compact' : 'flexible',
          callback: (token) => callbacks.current.onToken(token),
          // Cloudflare refreshes an expired widget itself; the stale token must not be sent.
          'expired-callback': () => callbacks.current.onToken(null),
          'error-callback': () => {
            callbacks.current.onToken(null)
            callbacks.current.onError?.()
          },
        })
      })
      .catch(() => {
        if (!cancelled) callbacks.current.onError?.()
      })
    return () => {
      cancelled = true
      if (widgetId.current !== undefined) window.turnstile?.remove(widgetId.current)
      widgetId.current = undefined
      // A re-render (theme or language change) starts without a token.
      callbacks.current.onToken(null)
    }
  }, [siteKey, theme, locale])

  if (!siteKey) return null
  return <div id={id} ref={container} tabIndex={-1} className={className} />
})
