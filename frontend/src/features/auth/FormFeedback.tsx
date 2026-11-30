import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Alert } from '../../components/ui/Alert'
import { useT } from '../../i18n/i18nContext'
import type { Translate } from '../../i18n/types'
import type { FormFailure } from './formErrors'
import { describeWait, formatClock, type ThrottleState } from './throttle'

interface FormFeedbackProps {
  failure: FormFailure | null
  throttle?: ThrottleState
}

function text(failure: FormFailure, t: Translate): string | null {
  switch (failure.kind) {
    case 'credentials':
      return t('auth.feedback.credentials')
    case 'network':
      return t('auth.feedback.network')
    case 'server':
      return t('auth.feedback.server')
    case 'suspended':
      return t('auth.feedback.suspended')
    case 'fields':
      // Server 422 texts are shown as sent (the API does not localize them yet).
      return failure.unmapped.length > 0 ? failure.unmapped.join(' ') : null
    case 'throttled':
      return failure.retryAfter
        ? t('auth.feedback.throttledFor', { wait: describeWait(failure.retryAfter, t) })
        : t('auth.feedback.throttled')
  }
}

/**
 * The single form-level alert (spec 3). It is replaced, never stacked, and receives focus when
 * it appears. The 429 countdown is aria-hidden so ticks are not announced.
 */
export function FormFeedback({ failure: ownFailure, throttle }: FormFeedbackProps) {
  const ref = useRef<HTMLDivElement>(null)
  const { t } = useT()
  // The lock deadline outlives this component (module state), but the failure is local. Coming
  // back to a locked form (e.g. login -> forgot password -> back) must still explain why submit is
  // disabled. The wait is read once at mount so the message text itself does not tick.
  const [waitOnMount] = useState(() => throttle?.secondsLeft ?? 0)
  const restored: FormFailure | null =
    !ownFailure && (throttle?.locked || throttle?.expired) && waitOnMount > 0 ? { kind: 'throttled', retryAfter: waitOnMount } : null
  const failure = ownFailure ?? restored

  useEffect(() => {
    if (ownFailure) ref.current?.focus()
  }, [ownFailure])

  if (!failure) return null
  const throttleDone = failure.kind === 'throttled' && throttle?.expired && !throttle.locked
  if (throttleDone) {
    return (
      <div ref={ref} tabIndex={-1} className="auth-alert">
        <Alert tone="success" role="status">
          {t('auth.feedback.canRetry')}
        </Alert>
      </div>
    )
  }
  const message = text(failure, t)
  if (!message) return null
  return (
    <div ref={ref} tabIndex={-1} className="auth-alert">
      <Alert tone="error" role="alert">
        <span>{message}</span>
        {failure.kind === 'throttled' && throttle?.locked && (
          <span aria-hidden="true" className="auth-alert__clock">
            {' '}
            {formatClock(throttle.secondsLeft)}
          </span>
        )}
        {failure.kind === 'suspended' && (
          <>
            {' '}
            <Link to="/contact">{t('auth.feedback.contactUs')}</Link>
          </>
        )}
        {failure.kind === 'server' && failure.requestId && (
          <span className="auth-alert__ref">{t('auth.feedback.reference', { id: failure.requestId })}</span>
        )}
      </Alert>
    </div>
  )
}
