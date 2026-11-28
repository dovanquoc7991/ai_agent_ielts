import { createContext, useContext } from 'react'
import type { LoginPayload, RegisterPayload, User } from '../../api'

export type AuthStatus = 'loading' | 'guest' | 'authenticated'

/**
 * Why the startup session check could not decide (status stays 'loading', nothing is cleared):
 * the server throttled it (429) or was unreachable/failing (network, timeout, 5xx).
 */
export type SessionProblem = 'rate_limited' | 'unavailable'

export interface AuthContextValue {
  status: AuthStatus
  user: User | null
  /** True after a 401 moved a signed-in user to guest (drives the session-expired dialog). */
  sessionExpired: boolean
  /** True after an explicit log out until the location leaves the protected page (guards must not redirect to /login). */
  signedOut: boolean
  /** Set while the startup check failed transiently. Auth state is unchanged; show a retry. */
  sessionProblem: SessionProblem | null
  sessionRetrying: boolean
  /** Re-runs the startup session check. */
  retrySession: () => void
  login: (payload: LoginPayload) => Promise<User>
  register: (payload: RegisterPayload) => Promise<User>
  /** Resolves once the session is gone locally (also when the server already forgot it). */
  logout: () => Promise<void>
  /** Re-reads /me. Resolves to the user, or null when signed out. Transient failures keep the current user. */
  refresh: () => Promise<User | null>
  /** Replaces the cached user after a profile update. */
  setUser: (user: User) => void
  dismissSessionExpired: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
