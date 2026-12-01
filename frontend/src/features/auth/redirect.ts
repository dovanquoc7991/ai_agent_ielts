import type { User } from '../../api'

/** The /admin area ships in Sprint 5: admins land on /admin after login. */
export const ADMIN_AREA_AVAILABLE = true

const MAX_NEXT_LENGTH = 512

const AUTH_PATHS = ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email']

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

function isAuthPath(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/'
  return AUTH_PATHS.some((a) => p === a || p.startsWith(`${a}/`))
}

function passesTextRules(value: string): boolean {
  if (value.length === 0 || value.length > MAX_NEXT_LENGTH) return false
  if (!value.startsWith('/')) return false
  if (value[1] === '/' || value[1] === '\\') return false
  if (value.includes('\\') || value.includes('://')) return false
  if (CONTROL_CHARS.test(value)) return false
  const path = value.split('?')[0]
  if (/\s/.test(path)) return false
  return true
}

/**
 * Open-redirect protection for `?next=` (docs/design/auth-account.md 7.3). Returns a same-origin
 * path (pathname + search + hash) or null. The value is checked both as given and after one
 * round of percent-decoding, so `/%5Cevil.com` is rejected like `/\evil.com`.
 */
export function getSafeNext(raw: string | null | undefined, opts: { isAdmin?: boolean } = {}): string | null {
  if (typeof raw !== 'string') return null
  if (!passesTextRules(raw)) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return null
  }
  if (!passesTextRules(decoded)) return null

  let url: URL
  try {
    url = new URL(raw, window.location.origin)
  } catch {
    return null
  }
  if (url.origin !== window.location.origin) return null
  if (isAuthPath(url.pathname)) return null
  // Never land on a page that would open the auth dialog again.
  if (url.searchParams.has('auth')) return null
  const isAdminPath = url.pathname === '/admin' || url.pathname.startsWith('/admin/')
  if (isAdminPath && !opts.isAdmin) return null
  return url.pathname + url.search + url.hash
}

/** Default landing page after login, by role (UI convenience only; the server authorizes). */
export function defaultLanding(user: Pick<User, 'role'> | null | undefined): string {
  return user?.role === 'ADMIN' && ADMIN_AREA_AVAILABLE ? '/admin' : '/dashboard'
}

/** Where to go after a successful auth action. */
export function resolveLanding(raw: string | null | undefined, user: Pick<User, 'role'> | null | undefined): string {
  return getSafeNext(raw, { isAdmin: user?.role === 'ADMIN' }) ?? defaultLanding(user)
}

/** Builds "/login?next=..." style targets, preserving a validated next. */
export function withNext(path: string, next: string | null | undefined): string {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path
}
