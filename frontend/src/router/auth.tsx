import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { usePublicSettings } from '../api'
import { Button } from '../components/ui/Button'
import { ErrorState } from '../components/ui/ErrorState'
import { Skeleton } from '../components/ui/Skeleton'
import { useAuth } from '../features/auth/authContext'
import { homeAuthHref, withoutAuthParams, type AuthKind } from '../features/auth/authDialogUrl'
import { defaultLanding, resolveLanding, withNext } from '../features/auth/redirect'
import { sessionProblemKey } from '../features/auth/sessionProblem'
import { useT } from '../i18n/i18nContext'
import { Seo } from '../seo'

/** Shell-shaped placeholder: never a flash of the login page while /me loads. */
function GuardSkeleton() {
  const { t } = useT()
  return (
    <div className="guard-skel" role="status">
      <span className="visually-hidden">{t('common.loading')}</span>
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
  const { t } = useT()
  return (
    <main id="main" tabIndex={-1} className="page-main">
      <ErrorState
        variant="inline"
        title={t('auth.session.unavailableTitle')}
        message={sessionProblem ? t(sessionProblemKey(sessionProblem)) : undefined}
        onRetry={retrySession}
        retrying={sessionRetrying}
      />
    </main>
  )
}

/** Guests on a protected page: the sign-in dialog over the home page, coming back afterwards. */
function signInHref(location: { pathname: string; search: string }): string {
  return homeAuthHref('login', withoutAuthParams(location))
}

/** Customer routes: guests get the sign-in dialog (`/?auth=login&next=<current path>`). */
export function RequireAuth() {
  const { status, sessionExpired, signedOut, sessionProblem } = useAuth()
  const location = useLocation()
  if (status === 'loading' && sessionProblem) return <SessionUnavailable />
  // While a session-expired dialog is up (or a deliberate logout is navigating home), stay on a
  // skeleton instead of redirecting to /login under it.
  if (status === 'loading' || (status === 'guest' && (sessionExpired || signedOut))) return <GuardSkeleton />
  if (status === 'guest') {
    return <Navigate to={signInHref(location)} replace state={{ notice: 'required' }} />
  }
  return <Outlet />
}

/** Admin routes: guests go to login, signed-in customers get the 403 page. */
export function RequireAdmin() {
  const { status, user, sessionExpired, signedOut, sessionProblem } = useAuth()
  const location = useLocation()
  const { t } = useT()
  if (status === 'loading' && sessionProblem) return <SessionUnavailable />
  if (status === 'loading' || (status === 'guest' && (sessionExpired || signedOut))) return <GuardSkeleton />
  if (status === 'guest') {
    return <Navigate to={signInHref(location)} replace state={{ notice: 'required' }} />
  }
  if (user?.role !== 'ADMIN') {
    return (
      <main id="main" tabIndex={-1} className="page-main">
        <Seo title={t('auth.forbidden.seoTitle')} noindex canonicalPath={false} />
        <ErrorState
          variant="403"
          actions={
            <Button to="/dashboard" variant="secondary">
              {t('auth.forbidden.goToDashboard')}
            </Button>
          }
        />
      </main>
    )
  }
  return <Outlet />
}

/**
 * Home ("/"): signed-in visitors go to their role landing (/admin or /dashboard); guests see the
 * overview page. A failed startup check renders the overview (the site banner offers a retry).
 */
export function HomeRoute() {
  const { status, user, sessionProblem } = useAuth()
  const [params] = useSearchParams()
  if (status === 'loading' && !sessionProblem) return <GuardSkeleton />
  // With the auth dialog open (`?auth=`), the dialog decides where a fresh sign-in goes (or keeps a
  // new account here for onboarding).
  if (status === 'authenticated' && user && !params.has('auth')) return <Navigate to={defaultLanding(user)} replace />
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
    return <Navigate to={signInHref(location)} replace state={{ notice: 'required' }} />
  }
  const required = settings.data?.email_verification_required_for_checkout !== false
  if (!required || user?.email_verified) return <Outlet />
  return <Navigate to={withNext('/verify-email', location.pathname + location.search)} replace />
}

/**
 * The former /login, /register and /forgot-password pages are for guests: a signed-in visitor is
 * sent on to the validated `next` (or the role default) without the dialog opening.
 */
export function GuestOnly() {
  const { status, user, sessionProblem } = useAuth()
  const [params] = useSearchParams()
  // Session check failed transiently: carry on to the dialog (the banner offers a retry) rather than hang.
  if (status === 'loading' && !sessionProblem) return <GuardSkeleton />
  if (status === 'authenticated' && user) return <Navigate to={resolveLanding(params.get('next'), user)} replace />
  return <Outlet />
}

/**
 * Old auth URLs (bookmarks, emails, the API's social sign-in error redirects to /login) open the
 * auth dialog over the home page, keeping `next`, `notice` and `social_error` (and router state).
 */
export function AuthRedirect({ kind }: { kind: AuthKind }) {
  const location = useLocation()
  const from = new URLSearchParams(location.search)
  const params = new URLSearchParams({ auth: kind })
  for (const key of ['next', 'notice', 'social_error']) {
    const value = from.get(key)
    if (value) params.set(key, value)
  }
  return <Navigate to={`/?${params.toString()}`} replace state={location.state} />
}
