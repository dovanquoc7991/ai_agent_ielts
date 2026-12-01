import { useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { resetPassword } from '../api'
import { Button } from '../components/ui/Button'
import { FormErrorSummary } from '../components/ui/FormErrorSummary'
import { PasswordStrength } from '../components/ui/PasswordStrength'
import { PasswordField } from '../components/ui/fields'
import { AuthCard } from '../features/auth/AuthCard'
import { homeAuthHref } from '../features/auth/authDialogUrl'
import { classifyFormError, type FormFailure } from '../features/auth/formErrors'
import { FormFeedback } from '../features/auth/FormFeedback'
import { createResetSchema, zodResolver, type ResetValues } from '../features/auth/schemas'
import { useThrottle } from '../features/auth/throttle'
import { useFormFocus } from '../features/auth/useFormFocus'
import { useT } from '../i18n/i18nContext'
import { Seo } from '../seo'

const FIELD_IDS = { password: 'reset-password', password_confirmation: 'reset-password-confirmation' }
const FIELDS = ['password', 'password_confirmation', 'token', 'email']

function InvalidLink() {
  const { t } = useT()
  return (
    <>
      <Seo title={t('auth.reset.seo')} noindex canonicalPath={false} />
      <AuthCard title={t('auth.reset.invalidTitle')}>
        <div className="authcard__status">
          <AlertTriangle size={40} className="authcard__icon authcard__icon--warning" aria-hidden="true" />
          <p>{t('auth.reset.invalidBody')}</p>
          <Button to={homeAuthHref('forgot')}>{t('auth.reset.requestNew')}</Button>
        </div>
        <p className="authcard__links">
          <Link to={homeAuthHref('login')}>{t('auth.backToLogin')}</Link>
        </p>
      </AuthCard>
    </>
  )
}

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const email = params.get('email') ?? ''
  const navigate = useNavigate()
  const throttle = useThrottle('reset')
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const { t } = useT()
  const schema = useMemo(() => createResetSchema(t), [t])

  const form = useForm<ResetValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { password: '', password_confirmation: '' },
  })
  const { summary, summaryRef, onInvalid, applyServerFields, clearSummary } = useFormFocus(form, FIELD_IDS)
  const { errors } = form.formState
  const password = form.watch('password')

  if (!token || !email || invalid) return <InvalidLink />

  const onValid = async (values: ResetValues) => {
    if (submitting || throttle.locked) return
    clearSummary()
    setFailure(null)
    setSubmitting(true)
    try {
      await resetPassword({ token, email, ...values })
      navigate(homeAuthHref('login'), { replace: true, state: { notice: 'reset' } })
    } catch (err) {
      const f = classifyFormError(err, { fields: FIELDS })
      if (f.kind === 'throttled') throttle.lock(f.retryAfter)
      if (f.kind === 'fields') {
        // A bad token or email means the link is dead; password rule errors stay inline.
        if (f.fields.token || f.fields.email) {
          setInvalid(true)
          return
        }
        applyServerFields(f.fields)
      }
      setFailure(f)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Seo title={t('auth.reset.seo')} noindex canonicalPath={false} />
      <AuthCard title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle', { email })}>
        <FormFeedback failure={failure} throttle={throttle} />
        <FormErrorSummary ref={summaryRef} errors={summary} title={t('auth.errorSummary')} />
        <form
          noValidate
          className="authcard__form"
          aria-busy={submitting || undefined}
          onSubmit={(e) => void form.handleSubmit(onValid, onInvalid)(e)}
        >
          <PasswordField
            label={t('auth.reset.newPassword')}
            id={FIELD_IDS.password}
            required
            autoComplete="new-password"
            autoCapitalize="none"
            hint={t('auth.reset.hint')}
            readOnly={submitting}
            error={errors.password?.message}
            {...form.register('password', {
              onChange: () => {
                if (form.getValues('password_confirmation')) void form.trigger('password_confirmation')
              },
            })}
          />
          <PasswordStrength value={password} email={email} checklist />
          <PasswordField
            label={t('auth.reset.confirm')}
            id={FIELD_IDS.password_confirmation}
            required
            autoComplete="new-password"
            autoCapitalize="none"
            readOnly={submitting}
            error={errors.password_confirmation?.message}
            {...form.register('password_confirmation')}
          />
          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={submitting}
            aria-disabled={throttle.locked || undefined}
          >
            {t('auth.reset.submit')}
          </Button>
        </form>
        <p className="authcard__links">
          <Link to={homeAuthHref('login')}>{t('auth.backToLogin')}</Link>
        </p>
      </AuthCard>
    </>
  )
}
