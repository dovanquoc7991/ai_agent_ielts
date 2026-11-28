import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { FormErrorSummary } from '../components/ui/FormErrorSummary'
import { PasswordField, TextField } from '../components/ui/fields'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { AuthCard } from '../features/auth/AuthCard'
import { useAuth } from '../features/auth/authContext'
import { classifyFormError, type FormFailure } from '../features/auth/formErrors'
import { FormFeedback } from '../features/auth/FormFeedback'
import { withNext } from '../features/auth/redirect'
import { loginSchema, zodResolver, type LoginValues } from '../features/auth/schemas'
import { useFormFocus } from '../features/auth/useFormFocus'
import { useThrottle } from '../features/auth/throttle'
import { Seo } from '../seo'

const FIELD_IDS = { email: 'login-email', password: 'login-password' }
const FIELDS = ['email', 'password'] as const

type Notice = 'reset' | 'expired' | 'required'

function noticeFrom(state: unknown): Notice | null {
  const n = (state as { notice?: unknown } | null)?.notice
  return n === 'reset' || n === 'expired' || n === 'required' ? n : null
}

export default function LoginPage() {
  const { login } = useAuth()
  const location = useLocation()
  const [params] = useSearchParams()
  const next = params.get('next')
  const desktop = useMediaQuery('(min-width: 1024px)')
  const throttle = useThrottle('login')
  const [notice, setNotice] = useState<Notice | null>(() => noticeFrom(location.state))
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { email: '', password: '' },
  })
  const { summary, summaryRef, onInvalid, clearSummary } = useFormFocus(form, FIELD_IDS)
  const { errors } = form.formState

  // Autofocus the email field only on desktop and only when no notice is waiting to be read.
  useEffect(() => {
    if (desktop && !notice) form.setFocus('email')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop])

  const onValid = async (values: LoginValues) => {
    if (submitting || throttle.locked) return
    clearSummary()
    setNotice(null)
    setFailure(null)
    setSubmitting(true)
    try {
      // Success flips the auth state; the GuestOnly route then redirects to the validated `next`.
      await login({ email: values.email.trim().toLowerCase(), password: values.password })
    } catch (err) {
      const f = classifyFormError(err, { login: true, fields: FIELDS })
      if (f.kind === 'throttled') throttle.lock(f.retryAfter)
      // The password stays in the field on every error.
      setFailure(f)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Seo title="Log in" noindex canonicalPath={false} />
      <AuthCard title="Log in" subtitle="Welcome back. Enter your details to continue.">
        {notice === 'reset' && (
          <Alert tone="success" role="status">
            Your password has been reset. Log in with your new password.
          </Alert>
        )}
        {notice === 'expired' && (
          <Alert tone="warning" role="status">
            Your session expired. Log in again to continue.
          </Alert>
        )}
        {notice === 'required' && (
          <Alert tone="info" role="status">
            Log in to continue.
          </Alert>
        )}
        <FormFeedback failure={failure} throttle={throttle} />
        <FormErrorSummary ref={summaryRef} errors={summary} />
        <form
          noValidate
          className="authcard__form"
          aria-busy={submitting || undefined}
          onSubmit={(e) => void form.handleSubmit(onValid, onInvalid)(e)}
        >
          <TextField
            label="Email"
            id={FIELD_IDS.email}
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            readOnly={submitting}
            error={errors.email?.message}
            {...form.register('email')}
          />
          <PasswordField
            label="Password"
            id={FIELD_IDS.password}
            autoComplete="current-password"
            readOnly={submitting}
            error={errors.password?.message}
            {...form.register('password')}
          />
          <div className="authcard__row">
            <Button variant="link" to="/forgot-password">
              Forgot password?
            </Button>
          </div>
          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={submitting}
            aria-disabled={throttle.locked || undefined}
          >
            Log in
          </Button>
        </form>
        <p className="authcard__links">
          <span>New here?</span> <Link to={withNext('/register', next)}>Create an account</Link>
        </p>
      </AuthCard>
    </>
  )
}
