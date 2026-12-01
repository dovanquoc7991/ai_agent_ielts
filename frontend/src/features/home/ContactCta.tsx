import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { Section } from '../../components/layout/Section'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { FormErrorSummary, type SummaryError } from '../../components/ui/FormErrorSummary'
import { Textarea, TextField } from '../../components/ui/fields'
import { Turnstile, turnstileSiteKey, type TurnstileHandle } from '../../components/ui/Turnstile'
import { useT } from '../../i18n/i18nContext'
import { describeWait } from '../auth/throttle'
import { classifyContactError, postContact } from '../contact/api'
import { ContactInfo } from '../contact/ContactInfo'
import { CONTACT_LIMITS, EMPTY_ADVICE, createAdviceSchema, zodFormResolver, type AdviceValues } from '../contact/schema'
import './contact-cta.css'

const FIELDS = ['name', 'email', 'phone', 'message'] as const
type Field = (typeof FIELDS)[number]

const IDS: Record<Field | 'robot', string> = {
  name: 'advice-name',
  email: 'advice-email',
  phone: 'advice-phone',
  message: 'advice-message',
  robot: 'advice-robot',
}

const ROBOT_ERROR_ID = 'advice-robot-error'

/** Server text for a missing token (StoreContactMessageRequest); any other turnstile_token error means it failed. */
const SERVER_ROBOT_REQUIRED = 'Please complete the robot check.'

/**
 * A robot-check error. `live`: announce it (role="alert") because it arrived on its own (widget
 * error); errors after a submit are announced by the error summary or by focusing the robot group,
 * which is described by the message.
 */
type RobotError = { text: string; live: boolean }

/**
 * Closing overview panel "Get advice today": a left-aligned split title and subtitle on top, then the
 * form card with the shared contact card (email and social icons) to its right from 1024px, stacked
 * below it on smaller screens. The site phone is not shown (only the Zalo button uses it). Normal band
 * tone (subtle, alternating after the FAQ).
 */
export function ContactCta() {
  const { t } = useT()
  return (
    <Section tone="subtle" id="get-advice" labelledBy="contact-cta-heading" className="contact-cta">
      <div className="contact-cta__head">
        <h2 id="contact-cta-heading" tabIndex={-1} className="section__title contact-cta__title">
          {t('home.contact.titleBefore')}
          <span className="section__hl">{t('home.contact.titleHighlight')}</span>
          {t('home.contact.titleAfter')}
        </h2>
        <p className="section__tagline contact-cta__tagline">{t('home.contact.sub')}</p>
      </div>
      <div className="contact-cta__layout">
        <div className="contact-cta__card">
          <AdviceForm />
        </div>
        <ContactInfo headingLevel={3} />
      </div>
    </Section>
  )
}

function AdviceForm() {
  const { t } = useT()
  const hasRobotCheck = Boolean(turnstileSiteKey())
  const schema = useMemo(() => createAdviceSchema(t), [t])
  const resolver = useMemo(() => zodFormResolver(schema), [schema])
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success'>('idle')
  const [serverError, setServerError] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [robotError, setRobotError] = useState<RobotError | null>(null)
  const turnstile = useRef<TurnstileHandle>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const successRef = useRef<HTMLHeadingElement>(null)

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors, submitCount },
  } = useForm<AdviceValues>({
    resolver,
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: EMPTY_ADVICE,
  })

  useEffect(() => {
    if (serverError) alertRef.current?.focus()
  }, [serverError])
  useEffect(() => {
    if (status === 'success') successRef.current?.focus()
  }, [status])

  const submitting = status === 'submitting'
  const missingToken = hasRobotCheck && !token

  const onToken = (next: string | null) => {
    setToken(next)
    if (next) setRobotError(null)
  }

  const onValid = async (values: AdviceValues) => {
    setServerError(null)
    if (missingToken) {
      setRobotError({ text: t('home.contact.robotRequired'), live: false })
      document.getElementById(IDS.robot)?.focus()
      return
    }
    setStatus('submitting')
    try {
      await postContact({
        name: values.name,
        email: values.email,
        subject: t('home.contact.subject'),
        message: values.message,
        ...(values.phone ? { phone: values.phone } : {}),
        ...(token ? { turnstile_token: token } : {}),
        ...(values.website ? { website: values.website } : {}),
      })
      reset(EMPTY_ADVICE)
      setStatus('success')
    } catch (err) {
      setStatus('idle')
      const online = typeof navigator === 'undefined' || navigator.onLine !== false
      const failure = classifyContactError(err, online)
      if (failure.kind === 'validation') {
        // The API does not localize its 422 texts: the known cases (phone, robot check) use our
        // own messages; other fields show the server text as sent.
        let first: Field | undefined
        for (const f of FIELDS) {
          const sent = failure.fields[f]
          if (sent) {
            setError(f, { type: 'server', message: f === 'phone' ? t('home.contact.phoneInvalid') : sent })
            first ??= f
          }
        }
        const sentRobot = failure.fields.turnstile_token
        const robot =
          sentRobot && t(sentRobot === SERVER_ROBOT_REQUIRED ? 'home.contact.robotRequired' : 'home.contact.robotFailed')
        // Without a site key there is no widget to show the robot error next to.
        if (robot && hasRobotCheck) setRobotError({ text: robot, live: false })
        if (first) setFocus(first)
        else if (robot && hasRobotCheck) document.getElementById(IDS.robot)?.focus()
        else setServerError(robot || t('home.contact.network'))
        return
      }
      if (failure.kind === 'rate_limited') {
        const wait = failure.retryAfter
        setServerError(
          wait && wait > 0 && wait <= 3600
            ? t('home.contact.rateLimitedFor', { wait: describeWait(wait, t) })
            : t('home.contact.rateLimited'),
        )
        return
      }
      setServerError(t(online ? 'home.contact.network' : 'home.contact.offline'))
    } finally {
      // Tokens are single use: every attempt that reached the server needs a fresh one.
      turnstile.current?.reset()
    }
  }

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (submitting) {
      e.preventDefault()
      return
    }
    void handleSubmit(onValid, () => {
      if (missingToken) setRobotError({ text: t('home.contact.robotRequired'), live: false })
    })(e)
  }

  if (status === 'success') {
    return (
      <div className="contact-cta__success" role="status">
        <CheckCircle2 size={40} aria-hidden="true" className="contact-cta__success-icon" />
        <h3 ref={successRef} tabIndex={-1}>
          {t('home.contact.successTitle')}
        </h3>
        <p>{t('home.contact.successText')}</p>
        <Button
          variant="secondary"
          onClick={() => {
            setStatus('idle')
            setServerError(null)
            setRobotError(null)
            window.setTimeout(() => setFocus('name'), 0)
          }}
        >
          {t('home.contact.sendAnother')}
        </Button>
      </div>
    )
  }

  const summary: SummaryError[] = FIELDS.flatMap((f) => {
    const message = errors[f]?.message
    return message ? [{ fieldId: IDS[f], message }] : []
  })
  if (robotError) summary.push({ fieldId: IDS.robot, message: robotError.text })

  return (
    <form
      noValidate
      aria-labelledby="contact-cta-form-title"
      aria-busy={submitting || undefined}
      onSubmit={onSubmit}
      className="contact-cta__form"
    >
      <h3 id="contact-cta-form-title" className="contact-cta__form-title">
        {t('home.contact.formTitle')}
      </h3>

      {serverError && (
        <div ref={alertRef} tabIndex={-1} className="contact-cta__alert">
          <Alert tone="error">{serverError}</Alert>
        </div>
      )}
      {submitCount > 0 && <FormErrorSummary errors={summary} title={t('home.contact.errorSummary')} />}

      <TextField
        label={t('home.contact.name')}
        required
        id={IDS.name}
        autoComplete="name"
        readOnly={submitting}
        error={errors.name?.message}
        {...register('name')}
      />
      <TextField
        label={t('home.contact.email')}
        required
        id={IDS.email}
        type="email"
        autoComplete="email"
        readOnly={submitting}
        error={errors.email?.message}
        {...register('email')}
      />
      <TextField
        label={t('home.contact.phone')}
        id={IDS.phone}
        type="tel"
        autoComplete="tel"
        readOnly={submitting}
        error={errors.phone?.message}
        {...register('phone')}
      />
      <Controller
        control={control}
        name="message"
        render={({ field, fieldState }) => (
          <Textarea
            label={t('home.contact.message')}
            required
            id={IDS.message}
            rows={4}
            maxLength={CONTACT_LIMITS.messageMax}
            readOnly={submitting}
            error={fieldState.error?.message}
            name={field.name}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            ref={field.ref}
          />
        )}
      />

      {/* Honeypot: off-screen (not display:none), hidden from assistive tech and the tab order. */}
      <div className="contact-cta__hp" aria-hidden="true">
        <label>
          {t('home.contact.honeypot')}
          <input type="text" tabIndex={-1} autoComplete="off" {...register('website')} />
        </label>
      </div>

      {hasRobotCheck && (
        // The group is the focus target (error summary link, failed submit): named, and described by the error.
        <div
          id={IDS.robot}
          tabIndex={-1}
          className="contact-cta__robot"
          role="group"
          aria-label={t('home.contact.robotCheck')}
          aria-describedby={robotError ? ROBOT_ERROR_ID : undefined}>
          <Turnstile
            ref={turnstile}
            onToken={onToken}
            onError={() => setRobotError({ text: t('home.contact.robotUnavailable'), live: true })}
          />
          {robotError && (
            <p id={ROBOT_ERROR_ID} className="field__error" role={robotError.live ? 'alert' : undefined}>
              <AlertCircle size={16} aria-hidden="true" />
              <span>{robotError.text}</span>
            </p>
          )}
        </div>
      )}

      <Button type="submit" size="lg" fullWidth loading={submitting}>
        {t('home.contact.submit')}
      </Button>
      <p className="contact-cta__legal">
        {t('home.contact.legalBefore')}
        <Link to="/privacy">{t('home.contact.legalLink')}</Link>
        {t('home.contact.legalAfter')}
      </p>
    </form>
  )
}
