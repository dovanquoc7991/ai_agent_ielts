import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { changePassword, queryKeys } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { FormErrorSummary } from '../../../components/ui/FormErrorSummary'
import { PasswordStrength } from '../../../components/ui/PasswordStrength'
import { PasswordField } from '../../../components/ui/fields'
import { useToast } from '../../../components/ui/toastContext'
import { useAuth } from '../../auth/authContext'
import { classifyFormError, type FormFailure } from '../../auth/formErrors'
import { FormFeedback } from '../../auth/FormFeedback'
import { passwordChangeSchema, zodResolver, type PasswordChangeValues } from '../../auth/schemas'
import { useThrottle } from '../../auth/throttle'
import { useFormFocus } from '../../auth/useFormFocus'

const FIELD_IDS = {
  current_password: 'pw-current',
  password: 'pw-new',
  password_confirmation: 'pw-confirm',
}
const FIELDS = Object.keys(FIELD_IDS)
const EMPTY: PasswordChangeValues = { current_password: '', password: '', password_confirmation: '' }

export function PasswordCard({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { user } = useAuth()
  const toast = useToast()
  const queryClient = useQueryClient()
  const throttle = useThrottle('password-change')
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [saving, setSaving] = useState(false)

  const form = useForm<PasswordChangeValues>({
    resolver: zodResolver(passwordChangeSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: EMPTY,
  })
  const { errors, isDirty } = form.formState
  const { summary, summaryRef, onInvalid, applyServerFields, clearSummary } = useFormFocus(form, FIELD_IDS)
  const password = form.watch('password')

  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange])

  const onSubmit = async (values: PasswordChangeValues) => {
    if (saving || throttle.locked) return
    clearSummary()
    setFailure(null)
    setSaving(true)
    try {
      await changePassword(values)
      // Cleared only on success; on errors the typed values stay.
      form.reset(EMPTY)
      toast.success('Password updated. Other devices were signed out.')
      void queryClient.invalidateQueries({ queryKey: queryKeys.me.sessions })
    } catch (err) {
      const f = classifyFormError(err, { fields: FIELDS })
      if (f.kind === 'throttled') throttle.lock(f.retryAfter)
      if (f.kind === 'fields') {
        const fields = { ...f.fields }
        if (fields.current_password) fields.current_password = 'Your current password is incorrect.'
        applyServerFields(fields)
      }
      setFailure(f)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card as="section" aria-labelledby="pw-heading" padding="lg">
      <div className="pcard">
        <h2 id="pw-heading">Change password</h2>
        <p className="pcard__help">Other devices are signed out when you change your password.</p>
        <FormFeedback failure={failure} throttle={throttle} />
        <FormErrorSummary ref={summaryRef} errors={summary} />
        <form noValidate className="pcard__form" onSubmit={(e) => void form.handleSubmit(onSubmit, onInvalid)(e)}>
          {/* Lets password managers attach the new password to the right account. */}
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={user?.email ?? ""}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="visually-hidden"
          />
          <PasswordField
            label="Current password"
            id={FIELD_IDS.current_password}
            required
            autoComplete="current-password"
            readOnly={saving}
            error={errors.current_password?.message}
            {...form.register('current_password')}
          />
          <PasswordField
            label="New password"
            id={FIELD_IDS.password}
            required
            autoComplete="new-password"
            autoCapitalize="none"
            hint="Use at least 10 characters with upper and lower case letters and a number."
            readOnly={saving}
            error={errors.password?.message}
            {...form.register('password', {
              onChange: () => {
                if (form.getValues('password_confirmation')) void form.trigger('password_confirmation')
              },
            })}
          />
          <PasswordStrength value={password} email={user?.email} checklist />
          <PasswordField
            label="Confirm new password"
            id={FIELD_IDS.password_confirmation}
            required
            autoComplete="new-password"
            autoCapitalize="none"
            readOnly={saving}
            error={errors.password_confirmation?.message}
            {...form.register('password_confirmation')}
          />
          <div className="pcard__actions">
            <Button type="submit" loading={saving} aria-disabled={throttle.locked || undefined}>
              Update password
            </Button>
          </div>
        </form>
      </div>
    </Card>
  )
}
