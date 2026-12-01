import { useMemo, useState } from 'react'
import { MailCheck } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { forgotPassword } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { classifyFormError, type FormFailure } from '../formErrors'
import { FormFeedback } from '../FormFeedback'
import { createForgotSchema, zodResolver, type ForgotValues } from '../schemas'
import { useThrottle } from '../throttle'
import { useCooldown } from '../useCooldown'
import { useRevalidateOnLocale } from '../useRevalidateOnLocale'

const FIELDS = ['email'] as const
const SEND_AGAIN_SECONDS = 60

interface ForgotFormProps {
  /** The address the link was sent to; the dialog shows the confirmation (and its title) while set. */
  sentTo: string | null
  onSentChange: (email: string | null) => void
  /** Carried over from the previous step. */
  defaultEmail?: string
  onBackToLogin: () => void
}

/** Forgot-password step of the auth dialog. The reset itself happens on the emailed reset page. */
export function ForgotForm({ sentTo, onSentChange, defaultEmail = '', onBackToLogin }: ForgotFormProps) {
  const throttle = useThrottle('forgot')
  const cooldown = useCooldown(null)
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { t } = useT()
  const schema = useMemo(() => createForgotSchema(t), [t])

  const form = useForm<ForgotValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { email: defaultEmail },
  })
  const { errors } = form.formState
  useRevalidateOnLocale(form)

  const send = async (email: string) => {
    if (submitting || throttle.locked) return
    setFailure(null)
    setSubmitting(true)
    try {
      await forgotPassword(email.trim().toLowerCase())
      // Same panel for every address: the API always answers 202.
      onSentChange(email.trim())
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
        <div className="authcard__status" role="status">
          <MailCheck size={40} className="authcard__icon" aria-hidden="true" />
          <p>{t('auth.forgot.sentBody', { email: sentTo })}</p>
          <p className="authcard__sub">{t('auth.forgot.spam')}</p>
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
                <span aria-hidden="true">{t('auth.forgot.sendAgainIn', { seconds: cooldown.secondsLeft })}</span>
                <span className="visually-hidden">{t('auth.forgot.sendAgain')}</span>
              </>
            ) : (
              t('auth.forgot.sendAgain')
            )}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              onSentChange(null)
              setFailure(null)
              form.reset({ email: '' })
            }}
          >
            {t('auth.forgot.differentEmail')}
          </Button>
        </div>
        <span className="visually-hidden" role="status" aria-live="polite">
          {cooldown.ended && !cooldown.active ? t('auth.forgot.canSendAgain') : ''}
        </span>
        <Button size="lg" fullWidth onClick={onBackToLogin}>
          {t('auth.backToLogin')}
        </Button>
      </>
    )
  }

  return (
    <>
      <FormFeedback failure={failure} throttle={throttle} />
      <form
        noValidate
        className="authcard__form"
        aria-busy={submitting || undefined}
        onSubmit={(e) => void form.handleSubmit((v) => send(v.email))(e)}
      >
        <TextField
          label={t('auth.email')}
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
        <Button type="submit" size="lg" fullWidth loading={submitting} aria-disabled={throttle.locked || undefined}>
          {t('auth.forgot.submit')}
        </Button>
      </form>
    </>
  )
}
