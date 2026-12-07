import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import {
  getMe,
  getSession,
  isAbortError,
  isApiError,
  login as apiLogin,
  logout as apiLogout,
  queryKeys,
  register as apiRegister,
  setOnboardingRequiredHandler,
  setUnauthorizedHandler,
  type LoginPayload,
  type RegisterPayload,
  type User,
} from '../../api'
import { clearIdempotencyKey } from '../checkout/idempotency'
import { clearContactDraft } from '../contact/schema'
import { AuthContext, type AuthContextValue, type AuthStatus, type SessionProblem } from './authContext'
import { SessionCheckBanner } from './SessionCheckBanner'
import { clearUserStorage } from './userStorage'
import { isProtectedPath, SessionExpiredDialog } from './SessionExpiredDialog'

interface AuthState {
  status: AuthStatus
  user: User | null
}

/** Automatic re-checks after a transient startup failure (the banner offers a manual retry after that). */
const MAX_AUTO_RETRIES = 3
const MIN_RETRY_SECONDS = 5
const MAX_RETRY_SECONDS = 60

interface SessionFailure {
  problem: SessionProblem
  retryAfter?: number
}

/**
 * Owns the signed-in user. On startup it asks GET /auth/session (always 200: user or null), so a
 * guest produces no failing request. Only `data: null` (or an explicit 401) means guest; a 429,
 * 5xx or network failure leaves the state untouched and surfaces a retry instead. No password or
 * token is ever kept here: the session lives in the HttpOnly cookie managed by the server.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const { pathname, search } = useLocation()
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null })
  const [sessionExpired, setSessionExpired] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const [failure, setFailure] = useState<SessionFailure | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [runId, setRunId] = useState(0)
  const statusRef = useRef<AuthStatus>('loading')
  const userRef = useRef<User | null>(null)
  const autoRetries = useRef(0)

  const apply = useCallback((next: AuthState) => {
    statusRef.current = next.status
    userRef.current = next.user
    setState(next)
  }, [])

  // Startup (and retries): decide guest vs authenticated. Results are ignored once something else
  // (login, register, a 401) has already decided the state.
  useEffect(() => {
    const controller = new AbortController()
    getSession(controller.signal)
      .then((res) => {
        if (statusRef.current !== 'loading') return
        setFailure(null)
        setRetrying(false)
        apply(res.data ? { status: 'authenticated', user: res.data } : { status: 'guest', user: null })
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || statusRef.current !== 'loading') return
        setRetrying(false)
        if (isApiError(err) && err.status === 401) {
          // Explicit "not signed in" (not expected from /auth/session, but unambiguous).
          setFailure(null)
          apply({ status: 'guest', user: null })
          return
        }
        // 429, 5xx, network, timeout, malformed body: we do not know. Keep the previous state.
        setFailure({
          problem: isApiError(err) && err.status === 429 ? 'rate_limited' : 'unavailable',
          retryAfter: isApiError(err) ? err.retryAfter : undefined,
        })
      })
    return () => controller.abort()
  }, [apply, runId])

  // Quiet automatic retry (honours Retry-After), a few times, then leave it to the banner button.
  useEffect(() => {
    if (!failure || autoRetries.current >= MAX_AUTO_RETRIES) return
    const seconds = Math.min(MAX_RETRY_SECONDS, Math.max(MIN_RETRY_SECONDS, failure.retryAfter ?? 0))
    const id = window.setTimeout(() => {
      autoRetries.current += 1
      setRunId((n) => n + 1)
    }, seconds * 1000)
    return () => window.clearTimeout(id)
  }, [failure])

  const retrySession = useCallback(() => {
    setRetrying(true)
    setRunId((n) => n + 1)
  }, [])

  // Only an explicit 401 on an authenticated request means the session is gone. A 429 or 5xx
  // never reaches this handler.
  const expireSession = useCallback(() => {
    if (statusRef.current !== 'authenticated') return
    apply({ status: 'guest', user: null })
    queryClient.clear()
    // Same shared-device hygiene as logout.
    clearContactDraft()
    clearIdempotencyKey()
    clearUserStorage()
    setSessionExpired(true)
  }, [apply, queryClient])
  useEffect(() => setUnauthorizedHandler(expireSession), [expireSession])

  // The "just logged out" flag only matters while the protected page is still mounted.
  const clearSignedOut = useCallback(() => setSignedOut(false), [])
  useEffect(() => {
    if (signedOut && !isProtectedPath(pathname, search)) clearSignedOut()
  }, [signedOut, pathname, search, clearSignedOut])

  const clearAccountCache = useCallback(() => {
    queryClient.removeQueries({ queryKey: ['account'] })
    queryClient.removeQueries({ queryKey: ['me'] })
    queryClient.removeQueries({ queryKey: queryKeys.cart.server })
  }, [queryClient])

  const login = useCallback(
    async (payload: LoginPayload) => {
      const res = await apiLogin(payload)
      clearAccountCache()
      setSessionExpired(false)
      setSignedOut(false)
      setFailure(null)
      apply({ status: 'authenticated', user: res.data })
      return res.data
    },
    [apply, clearAccountCache],
  )

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const res = await apiRegister(payload)
      clearAccountCache()
      setSessionExpired(false)
      setSignedOut(false)
      setFailure(null)
      apply({ status: 'authenticated', user: res.data })
      return res.data
    },
    [apply, clearAccountCache],
  )

  const logout = useCallback(async () => {
    try {
      await apiLogout()
    } catch (err) {
      // 401/419 mean the session is already gone: treat as logged out.
      if (!(isApiError(err) && (err.status === 401 || err.status === 419))) throw err
    }
    queryClient.clear()
    // Per-session drafts must not survive into the next user's session on a shared device.
    clearContactDraft()
    clearIdempotencyKey()
    clearUserStorage()
    setSessionExpired(false)
    setFailure(null)
    // Guards must not bounce a deliberate logout to /login?next=...; the caller navigates home.
    setSignedOut(true)
    apply({ status: 'guest', user: null })
  }, [apply, queryClient])

  const refresh = useCallback(async () => {
    try {
      const res = await getMe()
      apply({ status: 'authenticated', user: res.data })
      return res.data
    } catch (err) {
      if (isApiError(err) && err.status === 401) {
        // getMe skips the global handler, so expire the session the same way here.
        expireSession()
        if (statusRef.current !== 'guest') apply({ status: 'guest', user: null })
        return null
      }
      // 429, 5xx, network: the session is still valid as far as we know.
      return userRef.current
    }
  }, [apply, expireSession])

  // A 403 onboarding_required means the cached user is stale (onboarding not finished): re-read it,
  // which opens the onboarding survey (AuthDialog).
  // A burst of refused requests triggers a single re-read.
  const onboardingCheck = useRef<Promise<unknown> | null>(null)
  useEffect(
    () =>
      setOnboardingRequiredHandler(() => {
        if (onboardingCheck.current) return
        if (statusRef.current !== 'authenticated' || userRef.current?.onboarding_completed === false) return
        onboardingCheck.current = refresh().finally(() => {
          onboardingCheck.current = null
        })
      }),
    [refresh],
  )

  const dismissSessionExpired = useCallback(() => setSessionExpired(false), [])
  const setUser = useCallback((user: User) => apply({ status: 'authenticated', user }), [apply])

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      user: state.user,
      sessionExpired,
      signedOut,
      sessionProblem: state.status === 'loading' ? (failure?.problem ?? null) : null,
      sessionRetrying: retrying,
      retrySession,
      login,
      register,
      logout,
      refresh,
      setUser,
      dismissSessionExpired,
    }),
    [state, sessionExpired, signedOut, failure, retrying, retrySession, login, register, logout, refresh, setUser, dismissSessionExpired],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
      <SessionCheckBanner />
      <SessionExpiredDialog />
    </AuthContext.Provider>
  )
}
