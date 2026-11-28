import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { FormErrorSummary } from '../components/ui/FormErrorSummary'
import { PasswordStrength } from '../components/ui/PasswordStrength'
import { Checkbox, PasswordField, TextField } from '../components/ui/fields'
import { AuthCard } from '../features/auth/AuthCard'
import { useAuth } from '../features/auth/authContext'
import { classifyFormError, type FormFailure } from '../features/auth/formErrors'
import { FormFeedback } from '../features/auth/FormFeedback'
import { withNext } from '../features/auth/redirect'
import { registerSchema, zodResolver, type RegisterValues } from '../features/auth/schemas'
import { useThrottle } from '../features/auth/throttle'
import { useFormFocus } from '../features/auth/useFormFocus'
import { Seo } from '../seo'

const FIELD_IDS = {
  name: 'register-name',
  email: 'register-email',
  password: 'register-password',
  password_confirmation: 'register-password-confirmation',
  terms: 'register-terms',
}
const FIELDS = Object.keys(FIELD_IDS)

export default function RegisterPage() {
  const { register: registerAccount } = useAuth()
  const [params] = useSearchParams()
  const next = params.get('next')
  const throttle = useThrottle('register')
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [emailTaken, setEmailTaken] = useState(false)

  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { name: '', email: '', password: '', password_confirmation: '', terms: false },
  })
  const { summary, summaryRef, onInvalid, applyServerFields, clearSummary } = useFormFocus(form, FIELD_IDS)
  const { errors } = form.formState
  const password = form.watch('password')
  const email = form.watch('email')

  const onValid = async (values: RegisterValues) => {
    if (submitting || throttle.locked) return
    clearSummary()
    setFailure(null)
    setEmailTaken(false)
    setSubmitting(true)
    try {
      // Success flips the auth state; the GuestOnly route then moves on to the verification notice.
      await registerAccount({
        name: values.name.trim(),
        email: values.email.trim().toLowerCase(),
        password: values.password,
        password_confirmation: values.password_confirmation,
      })
    } catch (err) {
      const f = classifyFormError(err, { fields: FIELDS })
      if (f.kind === 'throttled') throttle.lock(f.retryAfter)
      if (f.kind === 'fields') {
        setEmailTaken(Boolean(f.fields.email))
        applyServerFields(f.fields)
      }
      setFailure(f)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Seo title="Create account" noindex canonicalPath={false} />
      <AuthCard title="Create your account" subtitle="Create an account to buy a package and track your access.">
        <FormFeedback failure={failure} throttle={throttle} />
        <FormErrorSummary ref={summaryRef} errors={summary} />
        <form
          noValidate
          className="authcard__form"
          aria-busy={submitting || undefined}
          onSubmit={(e) => void form.handleSubmit(onValid, onInvalid)(e)}
        >
          <TextField
            label="Full name"
            id={FIELD_IDS.name}
            required
            autoComplete="name"
            readOnly={submitting}
            error={errors.name?.message}
            {...form.register('name')}
          />
          <TextField
            label="Email"
            id={FIELD_IDS.email}
            required
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            readOnly={submitting}
            error={errors.email?.message}
            {...form.register('email')}
          />
          {emailTaken && (
            <p className="auth-note">
              <Link to={withNext('/login', next)}>Log in</Link>
              <Link to="/forgot-password">Reset your password</Link>
            </p>
          )}
          <PasswordField
            label="Password"
            id={FIELD_IDS.password}
            required
            autoComplete="new-password"
            autoCapitalize="none"
            hint="Use at least 10 characters with upper and lower case letters and a number. A longer phrase is stronger."
            readOnly={submitting}
            error={errors.password?.message}
            {...form.register('password', {
              onChange: () => {
                if (form.getValues('password_confirmation')) void form.trigger('password_confirmation')
              },
            })}
          />
          <PasswordStrength value={password} email={email} />
          <PasswordField
            label="Confirm password"
            id={FIELD_IDS.password_confirmation}
            required
            autoComplete="new-password"
            autoCapitalize="none"
            readOnly={submitting}
            error={errors.password_confirmation?.message}
            {...form.register('password_confirmation')}
          />
          <Checkbox
            id={FIELD_IDS.terms}
            label="I agree to the Terms of Service and Privacy Policy"
            description="Read the Terms of Service and the Privacy Policy before you continue."
            error={errors.terms?.message}
            {...form.register('terms')}
          />
          <p className="auth-note">
            <Link to="/terms" target="_blank" rel="noopener noreferrer">
              Terms of Service<span className="visually-hidden"> (opens in new tab)</span>
            </Link>
            <Link to="/privacy" target="_blank" rel="noopener noreferrer">
              Privacy Policy<span className="visually-hidden"> (opens in new tab)</span>
            </Link>
          </p>
          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={submitting}
            aria-disabled={throttle.locked || undefined}
          >
            Create account
          </Button>
        </form>
        <p className="authcard__links">
          <span>Already have an account?</span> <Link to={withNext('/login', next)}>Log in</Link>
        </p>
      </AuthCard>
    </>
  )
}
