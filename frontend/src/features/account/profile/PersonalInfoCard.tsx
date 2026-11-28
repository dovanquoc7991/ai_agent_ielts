import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { updateMe } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { TextField } from '../../../components/ui/fields'
import { useToast } from '../../../components/ui/toastContext'
import { useAuth } from '../../auth/authContext'
import { classifyFormError, type FormFailure } from '../../auth/formErrors'
import { FormFeedback } from '../../auth/FormFeedback'
import { profileSchema, zodResolver, type ProfileValues } from '../../auth/schemas'
import { useThrottle } from '../../auth/throttle'

const FIELDS = ['name', 'phone'] as const

export function PersonalInfoCard({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { user, setUser } = useAuth()
  const toast = useToast()
  const throttle = useThrottle('profile')
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [saving, setSaving] = useState(false)

  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { name: user?.name ?? '', phone: user?.phone ?? '' },
  })
  const { errors, isDirty } = form.formState

  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange])

  const onSubmit = async (values: ProfileValues) => {
    if (saving || throttle.locked) return
    setFailure(null)
    setSaving(true)
    try {
      const res = await updateMe({ name: values.name.trim(), phone: values.phone.trim() === '' ? null : values.phone.trim() })
      setUser(res.data)
      form.reset({ name: res.data.name, phone: res.data.phone ?? '' })
      toast.success('Changes saved.')
    } catch (err) {
      const f = classifyFormError(err, { fields: FIELDS })
      if (f.kind === 'throttled') throttle.lock(f.retryAfter)
      if (f.kind === 'fields') {
        for (const name of FIELDS) {
          if (f.fields[name]) form.setError(name, { type: 'server', message: f.fields[name] })
        }
        const first = FIELDS.find((n) => f.fields[n])
        if (first) form.setFocus(first)
      }
      setFailure(f)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card as="section" aria-labelledby="pi-heading" padding="lg">
      <div className="pcard">
        <h2 id="pi-heading">Personal information</h2>
        <p className="pcard__help">Your name and phone number.</p>
        <FormFeedback failure={failure} throttle={throttle} />
        <form noValidate className="pcard__form" onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}>
          <TextField
            label="Full name"
            id="pi-name"
            required
            autoComplete="name"
            readOnly={saving}
            error={errors.name?.message}
            {...form.register('name')}
          />
          <TextField
            label="Email"
            id="pi-email"
            type="email"
            autoComplete="email"
            readOnly
            value={user?.email ?? ''}
            hint="To change your email address, contact support."
          />
          <TextField
            label="Phone"
            id="pi-phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            hint="Optional. Include the country code."
            readOnly={saving}
            error={errors.phone?.message}
            {...form.register('phone')}
          />
          <div className="pcard__actions">
            <Button type="submit" loading={saving} disabled={!isDirty}>
              Save changes
            </Button>
            {isDirty && (
              <Button variant="ghost" onClick={() => form.reset()}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      </div>
    </Card>
  )
}
