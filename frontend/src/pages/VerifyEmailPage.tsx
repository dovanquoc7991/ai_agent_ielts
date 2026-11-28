import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, MailCheck } from 'lucide-react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { isApiError, usePublicSettings, verifyEmail, type VerifyEmailParams } from '../api'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { ErrorState } from '../components/ui/ErrorState'
import { Skeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/toastContext'
import { AuthCard } from '../features/auth/AuthCard'
import { useAuth } from '../features/auth/authContext'
import { ResendButton } from '../features/auth/ResendButton'
import { getSafeNext, resolveLanding, withNext } from '../features/auth/redirect'
import { useLogout } from '../features/auth/useLogout'
import { useResendVerification } from '../features/auth/useResendVerification'
import { Seo } from '../seo'

function readLinkParams(params: URLSearchParams): VerifyEmailParams | null {
  const id = params.get('id')
  const hash = params.get('hash')
  const expires = params.get('expires')
  const signature = params.get('signature')
  if (!id || !hash || !expires || !signature) return null
  return { id, hash, expires, signature }
}

/** /verify-email: the emailed link (id, hash, expires, signature) confirms; otherwise the pending notice. */
export default function VerifyEmailPage() {
  const [params] = useSearchParams()
  const link = readLinkParams(params)
  const hasAnyLinkParam = ['id', 'hash', 'expires', 'signature'].some((k) => params.has(k))
  if (link || hasAnyLinkParam) return <ConfirmView link={link} />
  return <PendingView />
}

/* ---------- confirm (from the email link) ---------- */

function ConfirmView({ link }: { link: VerifyEmailParams | null }) {
  const { status, refresh } = useAuth()
  const headingRef = useRef<HTMLHeadingElement>(null)

  const query = useQuery({
    queryKey: ['verify-email', link?.id, link?.hash, link?.expires, link?.signature],
    queryFn: ({ signal }) => verifyEmail(link as VerifyEmailParams, signal),
    enabled: link !== null,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  })

  const loadedUser = query.isSuccess && status === 'authenticated'
  useEffect(() => {
    // Refresh /me so the unverified banner disappears.
    if (loadedUser) void refresh()
  }, [loadedUser, refresh])

  const failedFinal =
    link === null || (query.isError && isApiError(query.error) && [403, 404, 422].includes(query.error.status))
  const done = query.isSuccess || failedFinal

  useEffect(() => {
    if (done) headingRef.current?.focus()
  }, [done])

  if (link !== null && query.isPending) {
    return (
      <>
        <Seo title="Verify your email" noindex canonicalPath={false} />
        <AuthCard title="Verifying your email">
          <div role="status" className="authcard__status">
            <span className="visually-hidden">Verifying...</span>
            <Skeleton variant="rect" width="100%" height={16} />
            <Skeleton variant="rect" width="60%" height={16} />
          </div>
        </AuthCard>
      </>
    )
  }

  if (query.isSuccess) {
    return (
      <>
        <Seo title="Email verified" noindex canonicalPath={false} />
        <AuthCard ref={headingRef} title="Email verified">
          <div className="authcard__status" role="status">
            <CheckCircle2 size={40} className="authcard__icon authcard__icon--success" aria-hidden="true" />
            <p>Thanks. Your email address is confirmed.</p>
          </div>
          <div className="authcard__actions">
            {status === 'authenticated' ? (
              <Button to="/dashboard">Continue</Button>
            ) : (
              <Button to={withNext('/login', '/dashboard')}>Log in</Button>
            )}
            <Button variant="secondary" to="/packages">
              Browse packages
            </Button>
          </div>
        </AuthCard>
      </>
    )
  }

  if (failedFinal) {
    return (
      <>
        <Seo title="Verify your email" noindex canonicalPath={false} />
        <AuthCard ref={headingRef} title="This link is invalid or has expired">
          <div className="authcard__status">
            <AlertTriangle size={40} className="authcard__icon authcard__icon--warning" aria-hidden="true" />
            <p>Request a new verification email to continue.</p>
          </div>
          <InvalidActions />
        </AuthCard>
      </>
    )
  }

  // Network or server failure: the link itself may still be fine.
  return (
    <>
      <Seo title="Verify your email" noindex canonicalPath={false} />
      <AuthCard title="Verify your email">
        <ErrorState
          variant="inline"
          title="We couldn't verify your email"
          message="Something went wrong. Please try again."
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      </AuthCard>
    </>
  )
}

function InvalidActions() {
  const { status } = useAuth()
  const resend = useResendVerification()
  if (status !== 'authenticated') {
    return (
      <div className="authcard__actions">
        <Button to={withNext('/login', '/verify-email')}>Log in to request a new link</Button>
      </div>
    )
  }
  return (
    <div className="authcard__actions">
      <ResendButton resend={resend} label="Send a new link" />
      {resend.status === 'error' && (
        <Alert tone="error">We couldn&apos;t send the email. Please try again.</Alert>
      )}
    </div>
  )
}

/* ---------- pending notice (signed in) ---------- */

function PendingView() {
  const { status, user, refresh } = useAuth()
  const location = useLocation()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const settings = usePublicSettings()
  const resend = useResendVerification()
  const { logout, pending } = useLogout()
  const alreadyVerified = status === 'authenticated' && user?.email_verified === true

  const stateNext = (location.state as { next?: unknown } | null)?.next
  const rawNext = typeof stateNext === 'string' ? stateNext : params.get('next')
  const next = getSafeNext(rawNext, { isAdmin: user?.role === 'ADMIN' })

  // Coming back to the tab after clicking the link elsewhere: re-read /me.
  useEffect(() => {
    if (status !== 'authenticated') return
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [status, refresh])

  const notified = useRef(false)
  useEffect(() => {
    if (alreadyVerified && !notified.current) {
      notified.current = true
      toast.info('Your email is already verified.')
    }
  }, [alreadyVerified, toast])

  if (status === 'loading') return <AuthCard title="Verify your email"><Skeleton variant="rect" height={120} /></AuthCard>
  if (status === 'guest' || !user) {
    return <Navigate to={withNext('/login', '/verify-email')} replace state={{ notice: 'required' }} />
  }
  if (alreadyVerified) return <Navigate to={resolveLanding(next, user)} replace />

  const required = settings.data?.email_verification_required_for_checkout === true
  return (
    <>
      <Seo title="Verify your email" noindex canonicalPath={false} />
      <AuthCard title="Verify your email">
        <div className="authcard__status">
          <MailCheck size={40} className="authcard__icon" aria-hidden="true" />
          <p>We sent a verification link to {user.email}. Open it to confirm your address.</p>
          <p className="authcard__sub">
            {required
              ? 'You need a verified email before you can check out. You can keep browsing in the meantime.'
              : 'Verifying lets us reach you about your orders.'}
          </p>
        </div>
        {resend.status === 'sent' && (
          <p className="authcard__sub" role="status">
            Sent to {user.email} just now.
          </p>
        )}
        {resend.status === 'error' && <Alert tone="error">We couldn&apos;t send the email. Please try again.</Alert>}
        <div className="authcard__actions">
          <ResendButton resend={resend} />
          <Button variant="secondary" onClick={() => navigate(resolveLanding(next, user))}>
            Continue
          </Button>
          <Button variant="ghost" loading={pending} onClick={() => void logout()}>
            Log out
          </Button>
        </div>
      </AuthCard>
    </>
  )
}
