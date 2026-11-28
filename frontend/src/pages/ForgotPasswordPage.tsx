import { useEffect, useRef, useState } from 'react'
import { MailCheck } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { forgotPassword } from '../api'
import { Button } from '../components/ui/Button'
import { TextField } from '../components/ui/fields'
import { AuthCard } from '../features/auth/AuthCard'
import { classifyFormError, type FormFailure } from '../features/auth/formErrors'
import { FormFeedback } from '../features/auth/FormFeedback'
import { forgotSchema, zodResolver, type ForgotValues } from '../features/auth/schemas'
import { useThrottle } from '../features/auth/throttle'
import { useCooldown } from '../features/auth/useCooldown'
import { Seo } from '../seo'

const FIELDS = ['email'] as const
const SEND_AGAIN_SECONDS = 60

export default function ForgotPasswordPage() {
  const throttle = useThrottle('forgot')
  const cooldown = useCooldown(null)
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  const form = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { email: '' },
  })
  const { errors } = form.formState

  useEffect(() => {
    if (sentTo) headingRef.current?.focus()
  }, [sentTo])

  const send = async (email: string) => {
    if (submitting || throttle.locked) return
    setFailure(null)
    setSubmitting(true)
    try {
      await forgotPassword(email.trim().toLowerCase())
      // Same panel for every address: the API always answers 202.
      setSentTo(email.trim())
      cooldown.start(SEND_AGAIN_SECONDS)
    } catch (err) {
      const f = classifyFormError(err, { fields: FIELDS })
      if (f.kind === 'throttled') throttle.lock(f.retryAfter)
      if (f.kind === 'fields' && f.fields.email) {
        form.setError('email', { type: 'server', message: f.fields.email })
        form.setFocus('email')
      }
      setFailure(f)
    } finally {
      setSubmitting(false)
    }
  }

  if (sentTo) {
    return (
      <>
        <Seo title="Check your email" noindex canonicalPath={false} />
        <AuthCard ref={headingRef} title="Check your email">
          <div className="authcard__status" role="status">
            <MailCheck size={40} className="authcard__icon" aria-hidden="true" />
            <p>
              If an account exists for {sentTo}, we sent a link to reset your password. The link works for a limited
              time.
            </p>
            <p className="authcard__sub">Didn&apos;t get it? Check your spam folder.</p>
          </div>
          <FormFeedback failure={failure} throttle={throttle} />
          <div className="authcard__actions">
            <Button
              variant="secondary"
              loading={submitting}
              aria-disabled={cooldown.active || throttle.locked || undefined}
              onClick={() => {
                if (!cooldown.active) void send(sentTo)
              }}
            >
              {cooldown.active ? (
                <>
                  <span aria-hidden="true">Send again in {cooldown.secondsLeft}s</span>
                  <span className="visually-hidden">Send again</span>
                </>
              ) : (
                'Send again'
              )}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setSentTo(null)
                setFailure(null)
                form.reset({ email: '' })
              }}
            >
              Use a different email
            </Button>
          </div>
          <span className="visually-hidden" role="status" aria-live="polite">
            {cooldown.ended && !cooldown.active ? 'You can send again now.' : ''}
          </span>
          <p className="authcard__links">
            <Link to="/login">Back to log in</Link>
          </p>
        </AuthCard>
      </>
    )
  }

  return (
    <>
      <Seo title="Reset your password" noindex canonicalPath={false} />
      <AuthCard
        title="Reset your password"
        subtitle="Enter your email and we'll send you a link to choose a new password."
      >
        <FormFeedback failure={failure} throttle={throttle} />
        <form
          noValidate
          className="authcard__form"
          aria-busy={submitting || undefined}
          onSubmit={(e) => void form.handleSubmit((v) => send(v.email))(e)}
        >
          <TextField
            label="Email"
            id="forgot-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            readOnly={submitting}
            error={errors.email?.message}
            {...form.register('email')}
          />
          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={submitting}
            aria-disabled={throttle.locked || undefined}
          >
            Send reset link
          </Button>
        </form>
        <p className="authcard__links">
          <Link to="/login">Back to log in</Link>
        </p>
      </AuthCard>
    </>
  )
}
