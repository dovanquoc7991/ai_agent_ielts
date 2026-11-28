import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Alert } from '../../components/ui/Alert'
import { MSG, type FormFailure } from './formErrors'
import { describeWait, formatClock, type ThrottleState } from './throttle'

interface FormFeedbackProps {
  failure: FormFailure | null
  throttle?: ThrottleState
}

function text(failure: FormFailure): string | null {
  switch (failure.kind) {
    case 'credentials':
      return MSG.credentials
    case 'network':
      return MSG.network
    case 'server':
      return MSG.server
    case 'suspended':
      return MSG.suspended
    case 'fields':
      return failure.unmapped.length > 0 ? failure.unmapped.join(' ') : null
    case 'throttled':
      return failure.retryAfter
        ? `Too many attempts. Try again in ${describeWait(failure.retryAfter)}.`
        : 'Too many attempts. Please wait a few minutes and try again.'
  }
}

/**
 * The single form-level alert (spec 3). It is replaced, never stacked, and receives focus when
 * it appears. The 429 countdown is aria-hidden so ticks are not announced.
 */
export function FormFeedback({ failure: ownFailure, throttle }: FormFeedbackProps) {
  const ref = useRef<HTMLDivElement>(null)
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
          You can try again now.
        </Alert>
      </div>
    )
  }
  const message = text(failure)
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
            <Link to="/contact">Contact us</Link>
          </>
        )}
        {failure.kind === 'server' && failure.requestId && (
          <span className="auth-alert__ref">Reference: {failure.requestId}</span>
        )}
      </Alert>
    </div>
  )
}
