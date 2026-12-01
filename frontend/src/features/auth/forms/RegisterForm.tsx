import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { FormErrorSummary } from '../../../components/ui/FormErrorSummary'
import { PasswordStrength } from '../../../components/ui/PasswordStrength'
import { Checkbox, PasswordField, TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { useAuth } from '../authContext'
import { classifyFormError, type FormFailure } from '../formErrors'
import { FormFeedback } from '../FormFeedback'
import { createRegisterSchema, zodResolver, type RegisterValues } from '../schemas'
import { SocialErrorAlert, SocialSignIn } from '../SocialSignIn'
import { useThrottle } from '../throttle'
import { useFormFocus } from '../useFormFocus'

const FIELD_IDS = {
  name: 'register-name',
  email: 'register-email',
  password: 'register-password',
  password_confirmation: 'register-password-confirmation',
  terms: 'register-terms',
}
const FIELDS = Object.keys(FIELD_IDS)
/** Step 2 focus goes to the first of these that is still empty (name on a first visit). */
const STEP2_ORDER = ['name', 'password', 'password_confirmation'] as const

export type RegisterStep = 1 | 2

interface RegisterFormProps {
  next: string | null
  /** Step 1 asks only for the email (social sign-up under it); step 2 is the full form. */
  step: RegisterStep
  onStepChange: (step: RegisterStep) => void
  socialAlertRef?: RefObject<HTMLDivElement | null>
  /** The typed email is carried over to the next step. */
  onLogin: (email: string) => void
  onForgot: (email: string) => void
}

/**
 * Sign-up steps of the auth dialog. Values survive going back to step 1. Success flips the auth
 * state to a new (not yet onboarded) account; the dialog then continues with the onboarding survey.
 */
export function RegisterForm({ next, step, onStepChange, socialAlertRef, onLogin, onForgot }: RegisterFormProps) {
  const { register: registerAccount } = useAuth()
  const throttle = useThrottle('register')
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [emailTaken, setEmailTaken] = useState(false)
  // Focus moves to a field only when step 2 opens, never on first render.
  const previousStep = useRef(step)
  const { t } = useT()
  const schema = useMemo(() => createRegisterSchema(t), [t])

  const form = useForm<RegisterValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { name: '', email: '', password: '', password_confirmation: '', terms: false },
  })
  const { summary, summaryRef, onInvalid, applyServerFields, clearSummary } = useFormFocus(form, FIELD_IDS)
  const { errors } = form.formState
  const password = form.watch('password')
  const email = form.watch('email')

  useEffect(() => {
    if (previousStep.current === step) return
    previousStep.current = step
    clearSummary()
    if (step !== 2) return
    const values = form.getValues()
    form.setFocus(STEP2_ORDER.find((name) => !values[name]) ?? 'name')
  }, [step, form, clearSummary])

  // Step 1 is client-side only: the email is checked with the full schema's email rule.
  const onContinue = async () => {
    if (await form.trigger('email')) onStepChange(2)
    else form.setFocus('email')
  }

  const onValid = async (values: RegisterValues) => {
    if (submitting || throttle.locked) return
    clearSummary()
    setFailure(null)
    setEmailTaken(false)
    setSubmitting(true)
    try {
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

  const emailProps = {
    label: t('auth.email'),
    id: FIELD_IDS.email,
    'aria-required': true,
    type: 'email',
    autoComplete: 'email',
    inputMode: 'email' as const,
    autoCapitalize: 'none',
    spellCheck: false,
    error: errors.email?.message,
    ...form.register('email'),
  }

  if (step === 1) {
    return (
      <>
        <SocialErrorAlert focusRef={socialAlertRef} />
        <FormFeedback failure={failure} throttle={throttle} />
        <form
          noValidate
          className="authcard__form"
          onSubmit={(e) => {
            e.preventDefault()
            void onContinue()
          }}
        >
          {/* A single field, so no "(required)" marker; aria-required stays. */}
          <TextField {...emailProps} />
          <Button type="submit" size="lg" fullWidth>
            {t('auth.register.submit')}
          </Button>
        </form>
        <SocialSignIn next={next} />
        <p className="authcard__links">
          <span>{t('auth.register.haveAccount')}</span>{' '}
          <Button variant="link" onClick={() => onLogin(email.trim())}>
            {t('auth.register.login')}
          </Button>
        </p>
        <p className="auth-dialog__legal">
          <Link to="/terms" target="_blank" rel="noopener">
            {t('auth.legalTerms')}
            <span className="visually-hidden"> {t('common.opensInNewTab')}</span>
          </Link>
          <Link to="/privacy" target="_blank" rel="noopener">
            {t('auth.legalPrivacy')}
            <span className="visually-hidden"> {t('common.opensInNewTab')}</span>
          </Link>
        </p>
      </>
    )
  }

  return (
    <>
      <FormFeedback failure={failure} throttle={throttle} />
      <FormErrorSummary ref={summaryRef} errors={summary} title={t('auth.errorSummary')} />
      <form
        noValidate
        className="authcard__form"
        aria-busy={submitting || undefined}
        onSubmit={(e) => void form.handleSubmit(onValid, onInvalid)(e)}
      >
        <TextField {...emailProps} required readOnly />
        {emailTaken && (
          <p className="auth-note">
            <Button variant="link" onClick={() => onLogin(email.trim())}>
              {t('auth.register.login')}
            </Button>
            <Button variant="link" onClick={() => onForgot(email.trim())}>
              {t('auth.register.resetPassword')}
            </Button>
          </p>
        )}
        <TextField
          label={t('auth.register.name')}
          id={FIELD_IDS.name}
          required
          autoComplete="name"
          readOnly={submitting}
          error={errors.name?.message}
          {...form.register('name')}
        />
        <PasswordField
          label={t('auth.password')}
          id={FIELD_IDS.password}
          required
          autoComplete="new-password"
          autoCapitalize="none"
          hint={t('auth.register.passwordHint')}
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
          label={t('auth.register.confirm')}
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
          label={t('auth.register.terms')}
          description={t('auth.register.termsDescription')}
          error={errors.terms?.message}
          {...form.register('terms')}
        />
        <Button type="submit" size="lg" fullWidth loading={submitting} aria-disabled={throttle.locked || undefined}>
          {t('auth.register.createAccount')}
        </Button>
      </form>
    </>
  )
}
