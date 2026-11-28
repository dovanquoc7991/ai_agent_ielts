import { useEffect, useRef, useState } from 'react'
import { usePublicSettings } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useAuth } from './authContext'
import { ResendButton } from './ResendButton'
import { useResendVerification } from './useResendVerification'
import './verify-banner.css'

const DISMISS_KEY = 'verify-banner-dismissed'

function wasDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Shown to signed-in users with an unverified email, but only when the public setting
 * email_verification_required_for_checkout is true. Informational (role="status"), never steals
 * focus, dismissible for the browser session.
 */
export function VerifyEmailBanner() {
  const { status, user } = useAuth()
  const settings = usePublicSettings()
  const resend = useResendVerification()
  const [dismissed, setDismissed] = useState(wasDismissed)
  const [justSent, setJustSent] = useState(false)
  const prev = useRef(resend.status)

  useEffect(() => {
    if (prev.current !== 'sent' && resend.status === 'sent') {
      setJustSent(true)
      const t = window.setTimeout(() => setJustSent(false), 5000)
      prev.current = resend.status
      return () => window.clearTimeout(t)
    }
    prev.current = resend.status
  }, [resend.status])

  const required = settings.data?.email_verification_required_for_checkout === true
  if (status !== 'authenticated' || !user || user.email_verified || !required || dismissed) return null

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* ignore */
    }
    setDismissed(true)
  }

  return (
    <div className="verify-banner">
      <Alert
        tone="warning"
        role="status"
        title="Verify your email to check out"
        onDismiss={dismiss}
        action={
          <div className="verify-banner__actions">
            <ResendButton resend={resend} label="Resend email" variant="secondary" size="sm" />
            <Button variant="link" size="sm" to="/verify-email">
              Open verification page
            </Button>
          </div>
        }
      >
        {justSent
          ? 'Verification email sent. Check your inbox.'
          : `We sent a link to ${user.email}. You can keep browsing until you are ready to buy.`}
        {resend.status === 'error' && <> We couldn&apos;t send the email. Please try again.</>}
      </Alert>
    </div>
  )
}
