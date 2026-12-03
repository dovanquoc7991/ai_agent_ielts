/**
 * Base URL of the backend, from VITE_API_URL (no trailing slash).
 *
 * In local development the SPA and API must use the same hostname because
 * Sanctum authenticates with host-scoped cookies. If VITE_API_URL was not
 * injected (for example when Vite is started directly), preserve the page's
 * hostname instead of silently falling back to localhost.
 */
const defaultApiUrl =
  typeof window !== 'undefined'
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : 'http://localhost:8000'

const configuredApiUrl = (import.meta.env.VITE_API_URL ?? defaultApiUrl).replace(/\/+$/, '')

// localhost and 127.0.0.1 are different cookie sites. In local development, keep the
// API on the exact host used to open the SPA even if Vite retained a stale injected URL.
export const API_URL: string = (() => {
  if (typeof window === 'undefined') return configuredApiUrl
  const pageHost = window.location.hostname
  const api = new URL(configuredApiUrl)
  const localHosts = new Set(['localhost', '127.0.0.1'])
  if (localHosts.has(pageHost) && localHosts.has(api.hostname)) {
    api.hostname = pageHost
    return api.toString().replace(/\/+$/, '')
  }
  return configuredApiUrl
})()

/** Default request timeout in milliseconds. */
export const DEFAULT_TIMEOUT_MS = 15_000
