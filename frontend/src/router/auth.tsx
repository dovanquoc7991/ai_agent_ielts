import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { usePublicSettings } from '../api'
import { Button } from '../components/ui/Button'
import { ErrorState } from '../components/ui/ErrorState'
import { Skeleton } from '../components/ui/Skeleton'
import { useAuth } from '../features/auth/authContext'
import { resolveLanding, withNext } from '../features/auth/redirect'
import { sessionProblemText } from '../features/auth/sessionProblem'
import { Seo } from '../seo'

/** Shell-shaped placeholder: never a flash of the login page while /me loads. */
function GuardSkeleton() {
  return (
    <div className="guard-skel" role="status">
      <span className="visually-hidden">Loading...</span>
      <Skeleton variant="rect" height={56} width="100%" />
      <div className="guard-skel__body">
        <Skeleton variant="title" width="40%" />
        <Skeleton variant="card" />
      </div>
    </div>
  )
}

/**
 * The startup session check failed transiently (429, 5xx, network): we do not know whether the
 * visitor is signed in, so never redirect to /login. Offer a retry instead.
 */
function SessionUnavailable() {
  const { sessionProblem, sessionRetrying, retrySession } = useAuth()
  return (
    <main id="main" tabIndex={-1} className="page-main">
      <ErrorState
        variant="inline"
        title="We couldn't check your session"
        message={sessionProblem ? sessionProblemText(sessionProblem) : undefined}
        onRetry={retrySession}
        retrying={sessionRetrying}
      />
    </main>
  )
}

/** Customer routes: guests go to /login?next=<current path>. */
export function RequireAuth() {
  const { status, sessionExpired, signedOut, sessionProblem } = useAuth()
  const location = useLocation()
  if (status === 'loading' && sessionProblem) return <SessionUnavailable />
  // While a session-expired dialog is up (or a deliberate logout is navigating home), stay on a
  // skeleton instead of redirecting to /login under it.
  if (status === 'loading' || (status === 'guest' && (sessionExpired || signedOut))) return <GuardSkeleton />
  if (status === 'guest') {
    return (
      <Navigate
        to={withNext('/login', location.pathname + location.search)}
        replace
        state={{ notice: 'required' }}
      />
    )
  }
  return <Outlet />
}

/** Admin routes: guests go to login, signed-in customers get the 403 page. */
export function RequireAdmin() {
  const { status, user, sessionExpired, signedOut, sessionProblem } = useAuth()
  const location = useLocation()
  if (status === 'loading' && sessionProblem) return <SessionUnavailable />
  if (status === 'loading' || (status === 'guest' && (sessionExpired || signedOut))) return <GuardSkeleton />
  if (status === 'guest') {
    return (
      <Navigate
        to={withNext('/login', location.pathname + location.search)}
        replace
        state={{ notice: 'required' }}
      />
    )
  }
  if (user?.role !== 'ADMIN') {
    return (
      <main id="main" tabIndex={-1} className="page-main">
        <Seo title="Access denied" noindex canonicalPath={false} />
        <ErrorState
          variant="403"
          actions={
            <Button to="/dashboard" variant="secondary">
              Go to dashboard
            </Button>
          }
        />
      </main>
    )
  }
  return <Outlet />
}

/**
 * Routes that need a verified email (checkout in Sprint 4). Passes through when the public
 * setting email_verification_required_for_checkout is false; the server stays authoritative.
 */
export function RequireVerified() {
  const { status, user, sessionProblem } = useAuth()
  const location = useLocation()
  const settings = usePublicSettings()
  if (status === 'loading' && sessionProblem) return <SessionUnavailable />
  if (status === 'loading' || settings.isPending) return <GuardSkeleton />
  if (status === 'guest') {
    return (
      <Navigate
        to={withNext('/login', location.pathname + location.search)}
        replace
        state={{ notice: 'required' }}
      />
    )
  }
  const required = settings.data?.email_verification_required_for_checkout !== false
  if (!required || user?.email_verified) return <Outlet />
  return <Navigate to={withNext('/verify-email', location.pathname + location.search)} replace />
}

/**
 * Login, register and forgot-password are for guests. A signed-in visitor is sent on to the
 * validated `next` (or the role default) without the form rendering. After registering, the
 * next stop is the verification notice (carrying `next` in router state).
 */
export function GuestOnly({ after = 'landing' }: { after?: 'landing' | 'verify' }) {
  const { status, user, sessionProblem } = useAuth()
  const [params] = useSearchParams()
  // Session check failed transiently: show the form (the banner offers a retry) rather than hang.
  if (status === 'loading' && !sessionProblem) return <GuardSkeleton />
  if (status === 'authenticated' && user) {
    const next = params.get('next')
    if (after === 'verify' && !user.email_verified) {
      return <Navigate to="/verify-email" replace state={{ next }} />
    }
    return <Navigate to={resolveLanding(next, user)} replace />
  }
  return <Outlet />
}
