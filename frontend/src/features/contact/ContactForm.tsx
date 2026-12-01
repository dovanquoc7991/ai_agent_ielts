import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { Controller, useForm, type FieldErrors } from 'react-hook-form'
import { Link } from 'react-router'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Textarea, TextField } from '../../components/ui/fields'
import { Turnstile, turnstileSiteKey, type TurnstileHandle } from '../../components/ui/Turnstile'
import { useToast } from '../../components/ui/toastContext'
import { CONTACT_FIELDS, GENERIC_ERROR, classifyContactError, postContact, type ContactField } from './api'
import {
  CONTACT_DRAFT_KEY as DRAFT_KEY,
  CONTACT_LIMITS,
  EMPTY_CONTACT,
  clearContactDraft as clearDraft,
  contactResolver,
  type ContactValues,
} from './schema'
import './contact.css'

const DRAFT_FIELDS = ['name', 'email', 'subject', 'message'] as const

const FIELD_IDS: Record<ContactField, string> = {
  name: 'contact-name',
  email: 'contact-email',
  subject: 'contact-subject',
  message: 'contact-message',
}
const ROBOT_ID = 'contact-robot'
const ROBOT_ERROR_ID = 'contact-robot-error'
const ROBOT_REQUIRED = 'Please complete the robot check.'
const ROBOT_UNAVAILABLE = "The robot check didn't complete. Please try again."

/**
 * A robot-check error. `live`: announce it (role="alert") because it arrived on its own (widget
 * error); errors after a submit are announced by the error summary, which always lists them here.
 */
type RobotError = { text: string; live: boolean }

function loadDraft(): ContactValues {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    if (!raw) return EMPTY_CONTACT
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const draft = { ...EMPTY_CONTACT }
    for (const k of DRAFT_FIELDS) if (typeof parsed[k] === 'string') draft[k] = parsed[k]
    return draft
  } catch {
    return EMPTY_CONTACT
  }
}

function saveDraft(values: Partial<ContactValues>) {
  try {
    const out: Record<string, string> = {}
    for (const k of DRAFT_FIELDS) out[k] = values[k] ?? ''
    if (DRAFT_FIELDS.every((k) => out[k] === '')) {
      sessionStorage.removeItem(DRAFT_KEY)
      return
    }
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(out))
  } catch {
    /* storage blocked: skip silently */
  }
}

function ErrorSummary({ errors, robotError }: { errors: FieldErrors<ContactValues>; robotError: RobotError | null }) {
  const items = CONTACT_FIELDS.filter((f) => errors[f]?.message).map((f) => ({ id: FIELD_IDS[f], message: errors[f]?.message }))
  if (robotError) items.push({ id: ROBOT_ID, message: robotError.text })
  if (items.length === 0) return null
  return (
    <div role="alert" className="form-summary">
      <p className="form-summary__title">Please fix the following</p>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              onClick={(e) => {
                e.preventDefault()
                document.getElementById(item.id)?.focus()
              }}
            >
              {item.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ContactForm() {
  const toast = useToast()
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success'>('idle')
  const [serverError, setServerError] = useState<string | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const successRef = useRef<HTMLHeadingElement>(null)
  // Cloudflare Turnstile (ADR-011): rendered only when a site key is configured; tokens are single use.
  const hasRobotCheck = Boolean(turnstileSiteKey())
  const turnstile = useRef<TurnstileHandle>(null)
  const [token, setToken] = useState<string | null>(null)
  const [robotError, setRobotError] = useState<RobotError | null>(null)
  const missingToken = hasRobotCheck && !token

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setFocus,
    watch,
    formState: { errors, submitCount },
  } = useForm<ContactValues>({
    resolver: contactResolver,
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: loadDraft(),
  })

  useEffect(() => {
    const sub = watch((values) => saveDraft(values))
    return () => sub.unsubscribe()
  }, [watch])

  useEffect(() => {
    if (serverError) alertRef.current?.focus()
  }, [serverError])
  useEffect(() => {
    if (status === 'success') successRef.current?.focus()
  }, [status])

  const submitting = status === 'submitting'

  const onValid = async (values: ContactValues) => {
    setServerError(null)
    if (missingToken) {
      setRobotError({ text: ROBOT_REQUIRED, live: false })
      document.getElementById(ROBOT_ID)?.focus()
      return
    }
    setStatus('submitting')
    try {
      await postContact({
        name: values.name,
        email: values.email,
        ...(values.subject ? { subject: values.subject } : {}),
        message: values.message,
        ...(token ? { turnstile_token: token } : {}),
        ...(values.website ? { website: values.website } : {}),
      })
      reset(EMPTY_CONTACT)
      clearDraft()
      setStatus('success')
      toast.success("Message sent. We'll reply as soon as we can.")
    } catch (err) {
      setStatus('idle')
      const failure = classifyContactError(err, typeof navigator === 'undefined' || navigator.onLine !== false)
      if (failure.kind === 'validation') {
        let first: ContactField | undefined
        for (const f of CONTACT_FIELDS) {
          const message = failure.fields[f]
          if (message) {
            setError(f, { type: 'server', message })
            first ??= f
          }
        }
        const robot = failure.fields.turnstile_token
        if (robot && hasRobotCheck) setRobotError({ text: robot, live: false })
        if (first) setFocus(first)
        else if (robot && hasRobotCheck) document.getElementById(ROBOT_ID)?.focus()
        else setServerError(robot ?? GENERIC_ERROR)
        return
      }
      setServerError(failure.message)
      toast.error(failure.message)
    } finally {
      // Every attempt that reached the server used up the token.
      turnstile.current?.reset()
    }
  }

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (submitting) {
      e.preventDefault()
      return
    }
    void handleSubmit(onValid, () => {
      if (missingToken) setRobotError({ text: ROBOT_REQUIRED, live: false })
    })(e)
  }

  if (status === 'success') {
    return (
      <div className="contact-success" role="status">
        <CheckCircle2 size={40} aria-hidden="true" className="contact-success__icon" />
        <h2 ref={successRef} tabIndex={-1}>
          Message sent
        </h2>
        <p>Thank you for contacting us. We&apos;ll reply as soon as we can.</p>
        <Button
          variant="secondary"
          onClick={() => {
            setStatus('idle')
            setServerError(null)
            setRobotError(null)
            window.setTimeout(() => setFocus('name'), 0)
          }}
        >
          Send another message
        </Button>
      </div>
    )
  }

  return (
    <form
      noValidate
      aria-labelledby="contact-form-heading"
      aria-busy={submitting || undefined}
      onSubmit={onSubmit}
      className="contact-form"
    >
      <h2 id="contact-form-heading">Send us a message</h2>

      {serverError && (
        <div ref={alertRef} tabIndex={-1} className="contact-form__alert">
          <Alert tone="error">{serverError}</Alert>
        </div>
      )}
      {submitCount > 0 && <ErrorSummary errors={errors} robotError={robotError} />}

      <TextField
        label="Full name"
        required
        id={FIELD_IDS.name}
        autoComplete="name"
        readOnly={submitting}
        error={errors.name?.message}
        {...register('name')}
      />
      <TextField
        label="Email address"
        required
        id={FIELD_IDS.email}
        type="email"
        autoComplete="email"
        inputMode="email"
        readOnly={submitting}
        error={errors.email?.message}
        {...register('email')}
      />
      <TextField
        label="Subject"
        id={FIELD_IDS.subject}
        readOnly={submitting}
        error={errors.subject?.message}
        {...register('subject')}
      />
      <Controller
        control={control}
        name="message"
        render={({ field, fieldState }) => (
          <Textarea
            label="Message"
            required
            id={FIELD_IDS.message}
            rows={6}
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
      <div className="hp" aria-hidden="true">
        <label>
          Leave this field empty
          <input type="text" tabIndex={-1} autoComplete="off" {...register('website')} />
        </label>
      </div>

      {hasRobotCheck && (
        // The group is the focus target (error summary link, failed submit): named, and described by the error.
        <div
          id={ROBOT_ID}
          tabIndex={-1}
          className="contact-form__robot"
          role="group"
          aria-label="Robot check"
          aria-describedby={robotError ? ROBOT_ERROR_ID : undefined}>
          <Turnstile
            ref={turnstile}
            onToken={(next) => {
              setToken(next)
              if (next) setRobotError(null)
            }}
            onError={() => setRobotError({ text: ROBOT_UNAVAILABLE, live: true })}
          />
          {robotError && (
            <p id={ROBOT_ERROR_ID} className="field__error" role={robotError.live ? 'alert' : undefined}>
              <AlertCircle size={16} aria-hidden="true" />
              <span>{robotError.text}</span>
            </p>
          )}
        </div>
      )}

      <div className="contact-form__actions">
        <Button type="submit" size="lg" loading={submitting}>
          Send message
        </Button>
      </div>
      <p className="contact-form__legal">
        By sending this message you agree to our <Link to="/privacy">Privacy policy</Link>.
      </p>
    </form>
  )
}
