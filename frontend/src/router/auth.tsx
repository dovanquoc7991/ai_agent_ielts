import { Navigate, Outlet, useLocation } from 'react-router'
import { ErrorState } from '../components/ui/ErrorState'
import { Skeleton } from '../components/ui/Skeleton'
import { AUTH_ENFORCED, useAuthState } from './authState'

/** Route guard for customer routes. Pass-through until Sprint 3 (see authState.ts). */
export function RequireAuth() {
  const auth = useAuthState()
  const location = useLocation()
  if (!AUTH_ENFORCED) return <Outlet />
  if (auth.status === 'loading') return <Skeleton variant="card" />
  if (auth.status === 'guest') {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  return <Outlet />
}

/** Route guard for admin routes. Pass-through until Sprint 3. */
export function RequireAdmin() {
  const auth = useAuthState()
  if (!AUTH_ENFORCED) return <Outlet />
  if (auth.status === 'loading') return <Skeleton variant="card" />
  if (auth.status !== 'authenticated') return <Navigate to="/login" replace />
  if (!auth.isAdmin) return <ErrorState variant="403" />
  return <Outlet />
}
