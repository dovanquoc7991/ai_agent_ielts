import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { updateMe } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { useToast } from '../../../components/ui/toastContext'
import { useT } from '../../../i18n/i18nContext'
import { useAuth } from '../../auth/authContext'
import { classifyFormError, type FormFailure } from '../../auth/formErrors'
import { FormFeedback } from '../../auth/FormFeedback'
import { zodResolver } from '../../auth/schemas'
import { useThrottle } from '../../auth/throttle'
import { useRevalidateOnLocale } from '../../auth/useRevalidateOnLocale'
import { AboutFields, AvatarField, GoalFields, TargetFields } from '../../onboarding/OnboardingFields'
import {
  API_FIELDS,
  changedProfileFields,
  createOnboardingSchema,
  fieldIds,
  focusField,
  requiredFields,
  valuesFromUser,
  type OnboardingValues,
} from '../../onboarding/schema'
import '../../onboarding/onboarding.css'

const ID_PREFIX = 'lp'

/**
 * Profile card to view and edit the onboarding answers (PATCH /me, changed fields only). The name
 * stays in Personal information. Fields never filled may stay empty; filled ones cannot be cleared.
 */
export function LearningProfileCard({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { user, setUser } = useAuth()
  const toast = useToast()
  const throttle = useThrottle('profile')
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [saving, setSaving] = useState(false)
  const { t } = useT()
  // The saved values: what counts as changed, and which fields may stay empty.
  const [saved, setSaved] = useState(() => valuesFromUser(user))
  const schema = useMemo(() => createOnboardingSchema(t, { initial: saved }), [t, saved])
  const required = useMemo(() => requiredFields(saved), [saved])
  const ids = fieldIds(ID_PREFIX)

  const form = useForm<OnboardingValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: saved,
  })
  useRevalidateOnLocale(form)
  const { isDirty } = form.formState

  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange])

  const onSubmit = async (values: OnboardingValues) => {
    if (saving || throttle.locked) return
    setFailure(null)
    setSaving(true)
    try {
      const changes = changedProfileFields(values, saved)
      const res = Object.keys(changes).length > 0 ? await updateMe(changes) : null
      const next = valuesFromUser(res?.data ?? user)
      if (res) setUser(res.data)
      setSaved(next)
      form.reset(next)
      toast.success(t('onboarding.profile.saved'))
    } catch (err) {
      const f = classifyFormError(err, { fields: API_FIELDS })
      if (f.kind === 'throttled') throttle.lock(f.retryAfter)
      if (f.kind === 'fields') {
        for (const name of API_FIELDS) {
          if (f.fields[name]) form.setError(name, { type: 'server', message: f.fields[name] })
        }
        const first = API_FIELDS.find((n) => f.fields[n])
        if (first) focusField(ids[first])
      }
      setFailure(f)
    } finally {
      setSaving(false)
    }
  }

  const onInvalid = () => {
    const first = (Object.keys(ids) as (keyof OnboardingValues)[]).find((n) => form.getFieldState(n).error)
    if (first) focusField(ids[first])
  }

  const props = {
    form,
    idPrefix: ID_PREFIX,
    disabled: saving,
    required,
    imageUrl: user?.avatar_image_url,
    legacyEmoji: user?.avatar_emoji,
  }
  return (
    <Card as="section" aria-labelledby="lp-heading" padding="lg">
      <div className="pcard">
        <h2 id="lp-heading">{t('onboarding.profile.title')}</h2>
        <p className="pcard__help">{t('onboarding.profile.help')}</p>
        <FormFeedback failure={failure} throttle={throttle} />
        <form noValidate className="pcard__form onb-form" onSubmit={(e) => void form.handleSubmit(onSubmit, onInvalid)(e)}>
          <AvatarField {...props} />
          <AboutFields {...props} withName={false} />
          <GoalFields {...props} />
          <TargetFields {...props} />
          <div className="pcard__actions">
            <Button type="submit" loading={saving} disabled={!isDirty}>
              {t('onboarding.profile.save')}
            </Button>
            {isDirty && (
              <Button variant="ghost" onClick={() => form.reset()}>
                {t('onboarding.profile.cancel')}
              </Button>
            )}
          </div>
        </form>
      </div>
    </Card>
  )
}
