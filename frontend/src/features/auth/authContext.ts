import { createContext, useContext } from 'react'
import type { LoginPayload, RegisterPayload, User } from '../../api'

export type AuthStatus = 'loading' | 'guest' | 'authenticated'

export interface AuthContextValue {
  status: AuthStatus
  user: User | null
  /** True after a 401 moved a signed-in user to guest (drives the session-expired dialog). */
  sessionExpired: boolean
  login: (payload: LoginPayload) => Promise<User>
  register: (payload: RegisterPayload) => Promise<User>
  /** Resolves once the session is gone locally (also when the server already forgot it). */
  logout: () => Promise<void>
  /** Re-reads /me. Resolves to the user, or null when signed out. */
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
