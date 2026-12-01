import { useMemo, useState, type RefObject } from 'react'
import { useForm } from 'react-hook-form'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { FormErrorSummary } from '../../../components/ui/FormErrorSummary'
import { Checkbox, PasswordField, TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { useAuth } from '../authContext'
import { classifyFormError, type FormFailure } from '../formErrors'
import { FormFeedback } from '../FormFeedback'
import { createLoginSchema, zodResolver, type LoginValues } from '../schemas'
import { SocialErrorAlert, SocialSignIn } from '../SocialSignIn'
import { useThrottle } from '../throttle'
import { useFormFocus } from '../useFormFocus'

const FIELD_IDS = { email: 'login-email', password: 'login-password' }
const FIELDS = ['email', 'password'] as const

export type LoginNotice = 'reset' | 'expired' | 'required'

interface LoginFormProps {
  next: string | null
  notice: LoginNotice | null
  /** Carried over from another step (e.g. the email-taken links of sign-up). */
  defaultEmail?: string
  socialAlertRef?: RefObject<HTMLDivElement | null>
  onForgot: (email: string) => void
  onRegister: () => void
}

/** Sign-in step of the auth dialog. Success flips the auth state; the dialog then moves on. */
export function LoginForm({
  next,
  notice: initialNotice,
  defaultEmail = '',
  socialAlertRef,
  onForgot,
  onRegister,
}: LoginFormProps) {
  const { login } = useAuth()
  const throttle = useThrottle('login')
  const [notice, setNotice] = useState<LoginNotice | null>(initialNotice)
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { t } = useT()
  const schema = useMemo(() => createLoginSchema(t), [t])

  const form = useForm<LoginValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { email: defaultEmail, password: '', remember: false },
  })
  const { summary, summaryRef, onInvalid, clearSummary } = useFormFocus(form, FIELD_IDS)
  const { errors } = form.formState

  const onValid = async (values: LoginValues) => {
    if (submitting || throttle.locked) return
    clearSummary()
    setNotice(null)
    setFailure(null)
    setSubmitting(true)
    try {
      await login({
        email: values.email.trim().toLowerCase(),
        password: values.password,
        remember: values.remember,
      })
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
      {notice === 'reset' && (
        <Alert tone="success" role="status">
          {t('auth.login.noticeReset')}
        </Alert>
      )}
      {notice === 'expired' && (
        <Alert tone="warning" role="status">
          {t('auth.login.noticeExpired')}
        </Alert>
      )}
      {notice === 'required' && (
        <Alert tone="info" role="status">
          {t('auth.login.noticeRequired')}
        </Alert>
      )}
      <SocialErrorAlert focusRef={socialAlertRef} />
      <FormFeedback failure={failure} throttle={throttle} />
      <FormErrorSummary ref={summaryRef} errors={summary} title={t('auth.errorSummary')} />
      <form
        noValidate
        className="authcard__form"
        aria-busy={submitting || undefined}
        onSubmit={(e) => void form.handleSubmit(onValid, onInvalid)(e)}
      >
        <TextField
          label={t('auth.email')}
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
          label={t('auth.password')}
          id={FIELD_IDS.password}
          autoComplete="current-password"
          readOnly={submitting}
          error={errors.password?.message}
          {...form.register('password')}
        />
        <div className="authcard__row">
          <Checkbox label={t('auth.login.remember')} id="login-remember" {...form.register('remember')} />
          <Button variant="link" onClick={() => onForgot(form.getValues('email').trim())}>
            {t('auth.login.forgot')}
          </Button>
        </div>
        <Button type="submit" size="lg" fullWidth loading={submitting} aria-disabled={throttle.locked || undefined}>
          {t('auth.login.submit')}
        </Button>
      </form>
      <SocialSignIn next={next} />
      <p className="authcard__links">
        <span>{t('auth.login.newHere')}</span>{' '}
        <Button variant="link" onClick={onRegister}>
          {t('auth.login.createAccount')}
        </Button>
      </p>
    </>
  )
}
