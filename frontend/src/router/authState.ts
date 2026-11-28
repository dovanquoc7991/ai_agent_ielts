import type { User } from '../api'
import { useAuth } from '../features/auth/authContext'

export type AuthState =
  | { status: 'loading' }
  | { status: 'guest' }
  | { status: 'authenticated'; isAdmin: boolean; user: User }

/** Read-only view of the auth context for guards and pages that only branch on the state. */
export function useAuthState(): AuthState {
  const { status, user } = useAuth()
  if (status === 'authenticated' && user) return { status, isAdmin: user.role === 'ADMIN', user }
  if (status === 'loading') return { status: 'loading' }
  return { status: 'guest' }
}
