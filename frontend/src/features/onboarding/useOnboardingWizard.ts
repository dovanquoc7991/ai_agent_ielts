import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useForm, type FieldPath } from 'react-hook-form'
import { completeOnboarding, type User } from '../../api'
import { classifyFormError, type FormFailure } from '../auth/formErrors'
import { zodResolver } from '../auth/schemas'
import { useThrottle } from '../auth/throttle'
import { useRevalidateOnLocale } from '../auth/useRevalidateOnLocale'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import {
  API_FIELDS,
  createOnboardingSchema,
  fieldIds,
  focusField,
  STEP_FIELDS,
  toPayload,
  valuesFromUser,
  type OnboardingField,
  type OnboardingValues,
} from './schema'

export const ONBOARDING_STEPS = 5
const ID_PREFIX = 'onb'
export const ONBOARDING_FORM_ID = 'onboarding-form'

const STEP_KEYS = ['about', 'avatar', 'purpose', 'level', 'target'] as const

/**
 * State of the five-step onboarding survey. The dialog host (AuthDialog) owns the one Modal, so
 * this hook supplies the step, title and actions while OnboardingStepBody renders the fields.
 * Nothing is saved until Finish (POST /me/onboarding).
 */
export function useOnboardingWizard({
  active,
  user,
  onDone,
}: {
  active: boolean
  user: User | null
  onDone: (user: User) => void
}) {
  const { t } = useT()
  const [step, setStep] = useState(0)
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const throttle = useThrottle('profile')
  const schema = useMemo(() => createOnboardingSchema(t), [t])
  const form = useForm<OnboardingValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: valuesFromUser(user),
  })
  useRevalidateOnLocale(form)
  const ids = fieldIds(ID_PREFIX)

  // Start from step 1 with the account's current values whenever the survey opens.
  const wasActive = useRef(false)
  useEffect(() => {
    if (active && !wasActive.current) {
      form.reset(valuesFromUser(user))
      setStep(0)
      setFailure(null)
    }
    wasActive.current = active
  }, [active, user, form])

  // Step whose first invalid field gets focus after validation errors (set by showErrorsOnStep), and
  // whether reaching it changes the step (the dialog then skips its heading focus).
  const pendingFocus = useRef<{ step: number; stepChange: boolean } | null>(null)
  const fieldFocused = useRef(false)

  const focusFirstError = useCallback(
    (fields: readonly OnboardingField[]) => {
      const name = fields.find((f) => form.getFieldState(f as FieldPath<OnboardingValues>).error)
      if (name) focusField(ids[name])
    },
    [form, ids],
  )

  useEffect(() => {
    const pending = pendingFocus.current
    if (!pending || pending.step !== step || submitting) return
    pendingFocus.current = null
    fieldFocused.current = pending.stepChange
    focusFirstError(STEP_FIELDS[step])
  }, [step, submitting, focusFirstError])

  const submit = async () => {
    if (submitting) return
    if (step < ONBOARDING_STEPS - 1) {
      const fields = STEP_FIELDS[step]
      if (await form.trigger(fields as FieldPath<OnboardingValues>[])) {
        setFailure(null)
        setStep(step + 1)
      } else focusFirstError(fields)
      return
    }
    await form.handleSubmit(
      async (values) => {
        if (throttle.locked) return
        setFailure(null)
        setSubmitting(true)
        try {
          const res = await completeOnboarding(toPayload(values))
          onDone(res.data)
        } catch (err) {
          const f = classifyFormError(err, { fields: API_FIELDS })
          if (f.kind === 'throttled') throttle.lock(f.retryAfter)
          if (f.kind === 'fields') showServerErrors(f.fields)
          setFailure(f)
        } finally {
          setSubmitting(false)
        }
      },
      (errors) => {
        // Earlier steps were validated on Continue; a stale error sends the user back to its step.
        const target = STEP_FIELDS.findIndex((fields) => fields.some((f) => errors[f]))
        showErrorsOnStep(target >= 0 ? target : step)
      },
    )()
  }

  /** 422: messages on their fields, then the first step holding one (focus after the step renders). */
  const showServerErrors = (fields: Record<string, string>) => {
    for (const name of API_FIELDS) {
      if (fields[name]) form.setError(name, { type: 'server', message: fields[name] })
    }
    const target = STEP_FIELDS.findIndex((list) => list.some((f) => fields[f]))
    if (target >= 0) showErrorsOnStep(target, true)
  }

  /**
   * Moves to the step holding the errors and focuses its first invalid field once that step is
   * rendered and the fields are enabled again (effect above).
   */
  const showErrorsOnStep = (target: number, afterSubmit = false) => {
    // After a request the fields are still disabled: wait for the render that enables them.
    if (target === step && !afterSubmit) {
      focusFirstError(STEP_FIELDS[target])
      return
    }
    pendingFocus.current = { step: target, stepChange: target !== step }
    setStep(target)
  }
  /**
   * For the dialog's step-change effect: true when this step change was caused by validation errors
   * (a field takes or took focus), so the heading must not.
   */
  const consumePendingFocus = (): boolean => {
    const handled = fieldFocused.current || Boolean(pendingFocus.current?.stepChange)
    fieldFocused.current = false
    return handled
  }

  const stepKey = STEP_KEYS[step]
  return {
    step,
    total: ONBOARDING_STEPS,
    titleKey: `onboarding.steps.${stepKey}.title` as MessageKey,
    subtitleKey: `onboarding.steps.${stepKey}.subtitle` as MessageKey,
    isLast: step === ONBOARDING_STEPS - 1,
    back: step > 0 && !submitting ? () => setStep(step - 1) : undefined,
    submit,
    consumePendingFocus,
    form,
    failure,
    throttle,
    submitting,
    idPrefix: ID_PREFIX,
    imageUrl: user?.avatar_image_url,
    legacyEmoji: user?.avatar_emoji,
  }
}

export type OnboardingWizardState = ReturnType<typeof useOnboardingWizard>
