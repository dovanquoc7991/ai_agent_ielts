/** Base URL of the backend, from VITE_API_URL (no trailing slash). */
export const API_URL: string = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
).replace(/\/+$/, '')

/** Default request timeout in milliseconds. */
export const DEFAULT_TIMEOUT_MS = 15_000
