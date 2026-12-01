import { useEffect, useMemo, useRef, useState } from 'react'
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
import { SocialErrorAlert, SocialSignIn } from '../features/auth/SocialSignIn'
import { createRegisterSchema, zodResolver, type RegisterValues } from '../features/auth/schemas'
import { useThrottle } from '../features/auth/throttle'
import { useFormFocus } from '../features/auth/useFormFocus'
import { useT } from '../i18n/i18nContext'
import { Seo } from '../seo'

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

export default function RegisterPage() {
  const { register: registerAccount } = useAuth()
  const [params] = useSearchParams()
  const next = params.get('next')
  const throttle = useThrottle('register')
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [emailTaken, setEmailTaken] = useState(false)
  // Step 1 asks only for the email (social sign-up sits under it); step 2 is the full form.
  const [step, setStep] = useState<1 | 2>(1)
  // Focus moves only on a step change, never on first render (SocialErrorAlert may own focus then).
  const stepChanged = useRef(false)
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
    if (!stepChanged.current) return
    stepChanged.current = false
    const values = form.getValues()
    form.setFocus(STEP2_ORDER.find((name) => !values[name]) ?? 'name')
  }, [step, form])

  const goToStep = (target: 1 | 2) => {
    clearSummary()
    stepChanged.current = true
    setStep(target)
  }

  // Step 1 is client-side only: the email is checked with the full schema's email rule.
  const onContinue = async () => {
    if (await form.trigger('email')) goToStep(2)
    else form.setFocus('email')
  }

  const emailField = (
    <TextField
      label={t('auth.email')}
      id={FIELD_IDS.email}
      // Step 1 has a single field, so the "(required)" marker is only shown in the full form.
      required={step === 2}
      aria-required="true"
      type="email"
      autoComplete="email"
      inputMode="email"
      autoCapitalize="none"
      spellCheck={false}
      readOnly={submitting}
      error={errors.email?.message}
      {...form.register('email')}
    />
  )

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
      <Seo title={t('auth.register.seo')} noindex canonicalPath={false} />
      <AuthCard title={t('auth.register.title')} subtitle={t('auth.register.subtitle')}>
        <SocialErrorAlert />
        <FormFeedback failure={failure} throttle={throttle} />
        <FormErrorSummary ref={summaryRef} errors={summary} title={t('auth.errorSummary')} />
        {/* Announces step 2; focus also moves to its first empty field. */}
        <p className="visually-hidden" aria-live="polite">
          {step === 2 ? t('auth.register.detailsStep') : ''}
        </p>
        {step === 1 ? (
          <>
            <form
              noValidate
              className="authcard__form"
              onSubmit={(e) => {
                e.preventDefault()
                void onContinue()
              }}
            >
              {emailField}
              <Button type="submit" size="lg" fullWidth>
                {t('auth.register.submit')}
              </Button>
            </form>
            <SocialSignIn next={next} />
          </>
        ) : (
          <>
            <form
              noValidate
              className="authcard__form"
              aria-busy={submitting || undefined}
              onSubmit={(e) => void form.handleSubmit(onValid, onInvalid)(e)}
            >
              <TextField
                label={t('auth.register.name')}
                id={FIELD_IDS.name}
                required
                autoComplete="name"
                readOnly={submitting}
                error={errors.name?.message}
                {...form.register('name')}
              />
              {emailField}
              {emailTaken && (
                <p className="auth-note">
                  <Link to={withNext('/login', next)}>{t('auth.register.login')}</Link>
                  <Link to="/forgot-password">{t('auth.register.resetPassword')}</Link>
                </p>
              )}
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
              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={submitting}
                aria-disabled={throttle.locked || undefined}
              >
                {t('auth.register.submit')}
              </Button>
            </form>
            {/* The other sign-up options stay available under the full form. */}
            <SocialSignIn next={next} />
          </>
        )}
        <p className="authcard__links">
          <span>{t('auth.register.haveAccount')}</span>{' '}
          <Link to={withNext('/login', next)}>{t('auth.register.login')}</Link>
        </p>
      </AuthCard>
    </>
  )
}
