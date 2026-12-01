import { useCallback } from 'react'
import { useLocation } from 'react-router'

/** Steps of the auth dialog, opened with `?auth=` on any page (docs/design-system/README.md). */
export type AuthKind = 'login' | 'register' | 'forgot'

const KINDS: readonly AuthKind[] = ['login', 'register', 'forgot']

/** Query parameters owned by the auth dialog; removed when it closes. */
const DIALOG_PARAMS = ['auth', 'next', 'social_error', 'notice']

/**
 * Copies the dialog's parameters from `from` onto `to`, for pages that rewrite their own query
 * string (e.g. the catalog filters) so they do not close the dialog opened over them.
 */
export function withAuthDialogParams(to: URLSearchParams, from: URLSearchParams): URLSearchParams {
  for (const p of DIALOG_PARAMS) {
    const value = from.get(p)
    if (value !== null) to.set(p, value)
  }
  return to
}

interface LocationLike {
  pathname: string
  search: string
}

export function parseAuthKind(value: string | null): AuthKind | null {
  return (KINDS as readonly string[]).includes(value ?? '') ? (value as AuthKind) : null
}

function withSearch(pathname: string, params: URLSearchParams): string {
  const qs = params.toString()
  return qs ? `${pathname}?${qs}` : pathname
}

/**
 * Link that opens the auth dialog over `location` (its other query parameters stay). `next` replaces
 * the current one when given; otherwise an existing `next` is kept (switching between steps).
 */
export function authHref(location: LocationLike, kind: AuthKind, next?: string | null): string {
  const params = new URLSearchParams(location.search)
  params.delete('social_error')
  params.delete('notice')
  params.set('auth', kind)
  if (next !== undefined) {
    if (next) params.set('next', next)
    else params.delete('next')
  }
  return withSearch(location.pathname, params)
}

/** The auth dialog over the home page (from pages that cannot host it, and for guests on protected pages). */
export function homeAuthHref(kind: AuthKind, next?: string | null): string {
  return authHref({ pathname: '/', search: '' }, kind, next)
}

/** The location without the dialog's parameters: the page with the dialog closed, or a `next` target. */
export function withoutAuthParams(location: LocationLike): string {
  const params = new URLSearchParams(location.search)
  for (const p of DIALOG_PARAMS) params.delete(p)
  return withSearch(location.pathname, params)
}

/** `authHref` bound to the current location. */
export function useAuthHref(): (kind: AuthKind, next?: string | null) => string {
  const location = useLocation()
  return useCallback((kind: AuthKind, next?: string | null) => authHref(location, kind, next), [location])
}
