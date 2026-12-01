import { lazy, Suspense, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from './authContext'
import { parseAuthKind } from './authDialogUrl'
import { loadAuthDialog, prefetchAuthDialog } from './authDialogLoader'
import { resolveLanding } from './redirect'

const AuthDialogContent = lazy(loadAuthDialog)

/**
 * The one dialog for sign in, sign up and forgot password (`?auth=login|register|forgot` on any
 * page), and for the onboarding survey, which a customer who has not finished it sees on every
 * page (ADR-014): right after sign-up in the same dialog, and again after a reload or a social
 * sign-up. Mounted once in RootLayout; the dialog itself is a lazy chunk rendered only while open.
 */
export function AuthDialog() {
  const { status, user, sessionProblem } = useAuth()
  const { search } = useLocation()
  const navigate = useNavigate()
  const params = new URLSearchParams(search)
  const kind = parseAuthKind(params.get('auth'))
  const next = params.get('next')
  const needsOnboarding =
    status === 'authenticated' && user?.role === 'CUSTOMER' && user.onboarding_completed === false
  // A failed startup check leaves the state unknown: show the form (the banner offers a retry).
  const guest = status === 'guest' || (status === 'loading' && sessionProblem !== null)
  const open = needsOnboarding || (kind !== null && guest)

  // Signed in while `?auth=` is open (just signed in, just onboarded, or an old link): leave for the
  // validated `next` or the role landing, as the former guest-only pages did.
  useEffect(() => {
    if (status === 'authenticated' && user && kind && !needsOnboarding) {
      void navigate(resolveLanding(next, user), { replace: true })
    }
  }, [status, user, kind, needsOnboarding, next, navigate])

  useEffect(() => {
    if (needsOnboarding) prefetchAuthDialog()
  }, [needsOnboarding])

  if (!open) return null
  return (
    <Suspense fallback={null}>
      <AuthDialogContent kind={kind} needsOnboarding={needsOnboarding} />
    </Suspense>
  )
}
