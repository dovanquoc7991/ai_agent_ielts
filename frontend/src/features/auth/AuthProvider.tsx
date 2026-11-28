import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  getMe,
  isAbortError,
  isApiError,
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
  setUnauthorizedHandler,
  type LoginPayload,
  type RegisterPayload,
  type User,
} from '../../api'
import { AuthContext, type AuthContextValue, type AuthStatus } from './authContext'
import { SessionExpiredDialog } from './SessionExpiredDialog'

interface AuthState {
  status: AuthStatus
  user: User | null
}

/**
 * Owns the signed-in user. Loads /me on startup (loading -> guest | authenticated). No password
 * or token is ever kept here: the session lives in the HttpOnly cookie managed by the server.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null })
  const [sessionExpired, setSessionExpired] = useState(false)
  const statusRef = useRef<AuthStatus>('loading')

  const apply = useCallback((next: AuthState) => {
    statusRef.current = next.status
    setState(next)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getMe(controller.signal)
      .then((res) => apply({ status: 'authenticated', user: res.data }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return
        // 401 is the normal guest answer. Any other failure also leaves us as a guest: the
        // protected API calls will report their own errors.
        apply({ status: 'guest', user: null })
      })
    return () => controller.abort()
  }, [apply])

  // A 401 anywhere while signed in means the session is gone.
  useEffect(() => {
    return setUnauthorizedHandler(() => {
      if (statusRef.current !== 'authenticated') return
      apply({ status: 'guest', user: null })
      queryClient.clear()
      setSessionExpired(true)
    })
  }, [apply, queryClient])

  const clearAccountCache = useCallback(() => {
    queryClient.removeQueries({ queryKey: ['account'] })
    queryClient.removeQueries({ queryKey: ['me'] })
  }, [queryClient])

  const login = useCallback(
    async (payload: LoginPayload) => {
      const res = await apiLogin(payload)
      clearAccountCache()
      setSessionExpired(false)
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
    setSessionExpired(false)
    apply({ status: 'guest', user: null })
  }, [apply, queryClient])

  const refresh = useCallback(async () => {
    try {
      const res = await getMe()
      apply({ status: 'authenticated', user: res.data })
      return res.data
    } catch (err) {
      if (isApiError(err) && err.status === 401) apply({ status: 'guest', user: null })
      return null
    }
  }, [apply])

  const dismissSessionExpired = useCallback(() => setSessionExpired(false), [])
  const setUser = useCallback((user: User) => apply({ status: 'authenticated', user }), [apply])

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      user: state.user,
      sessionExpired,
      login,
      register,
      logout,
      refresh,
      setUser,
      dismissSessionExpired,
    }),
    [state, sessionExpired, login, register, logout, refresh, setUser, dismissSessionExpired],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
      <SessionExpiredDialog />
    </AuthContext.Provider>
  )
}
