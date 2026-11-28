import { useId, useState, type ReactNode } from 'react'
import { patchAdminSettings, type AdminSetting } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Select, Switch, TextField, Textarea } from '../../components/ui/fields'
import { Lock } from 'lucide-react'
import { reasonText } from './reasons'
import { fieldErrors, useAdminMutation } from './useAdminMutation'
import { FormAlert } from './ui'
import { isApiError } from '../../api'

export interface SettingField {
  key: string
  label: string
  kind?: 'text' | 'textarea' | 'select' | 'switch'
  max?: number
  hint?: string
  required?: boolean
  type?: string
  options?: { value: string; label: string }[]
  /** Needs an explicit confirmation before saving a changed value. */
  confirm?: { title: string; description: string }
}

interface Props {
  title: string
  description?: string
  fields: SettingField[]
  settings: AdminSetting[]
  isPrivate?: boolean
  notice?: ReactNode
  children?: ReactNode
}

const asText = (v: unknown) => (typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v))

/** One settings card with its own Save: sends only the changed keys of this section in PATCH /settings. */
export function SettingsSection({ title, description, fields, settings, isPrivate, notice, children }: Props) {
  const headingId = useId()
  const serverValue = (key: string): unknown => settings.find((s) => s.key === key)?.value
  const initial = () => Object.fromEntries(fields.map((f) => [f.key, f.kind === 'switch' ? serverValue(f.key) !== false : asText(serverValue(f.key))]))
  const [values, setValues] = useState<Record<string, string | boolean>>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)

  const base = initial()
  const changed = fields.filter((f) => values[f.key] !== base[f.key])

  const save = useAdminMutation(
    () => {
      const payload: Record<string, unknown> = {}
      for (const f of changed) {
        const v = values[f.key]
        payload[f.key] = f.kind === 'switch' ? v : typeof v === 'string' && v.trim() === '' && !f.required ? null : v
      }
      return patchAdminSettings(payload)
    },
    {
      public: true,
      success: 'Settings saved.',
      onSuccess: () => {
        setErrors({})
        setFormError(null)
        setConfirm(false)
      },
      onError: (err) => {
        setConfirm(false)
        const mapped: Record<string, string> = {}
        for (const [k, m] of Object.entries(fieldErrors(err))) mapped[k.replace(/^settings\./, '')] = m
        setErrors(mapped)
        if (isApiError(err) && err.reason === 'currency_locked') {
          setErrors({ currency: reasonText(err) ?? '' })
          setFormError(reasonText(err) ?? null)
        } else if (isApiError(err) && err.status === 409) setFormError(reasonText(err) ?? null)
        else if (isApiError(err) && err.status === 422) setFormError('Could not save. Check the highlighted fields.')
      },
    },
  )

  const needsConfirm = changed.find((f) => f.confirm)
  const submit = () => {
    setFormError(null)
    if (changed.length === 0) return
    if (needsConfirm) setConfirm(true)
    else save.mutate()
  }

  return (
    <Card as="section" padding="lg" aria-labelledby={headingId}>
      <form
        className="adm-fieldset"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="adm-row">
          <h2 id={headingId} className="adm-row__main">
            {title}
          </h2>
          {isPrivate && (
            <Badge tone="warning" icon={<Lock size={12} />}>
              Private
            </Badge>
          )}
        </div>
        {description && <p className="adm-note">{description}</p>}
        {notice}
        <FormAlert message={formError} />
        {fields.map((f) => {
          const update = (v: string | boolean) => {
            setValues((cur) => ({ ...cur, [f.key]: v }))
            setErrors((cur) => ({ ...cur, [f.key]: '' }))
          }
          if (f.kind === 'switch') {
            return <Switch key={f.key} label={f.label} checked={values[f.key] === true} onChange={update} />
          }
          if (f.kind === 'textarea') {
            return (
              <Textarea
                key={f.key}
                label={f.label}
                rows={f.max && f.max > 500 ? 6 : 3}
                maxLength={f.max}
                hint={f.hint}
                value={String(values[f.key])}
                error={errors[f.key] || undefined}
                onChange={(e) => update(e.target.value)}
              />
            )
          }
          if (f.kind === 'select') {
            return (
              <Select
                key={f.key}
                label={f.label}
                hint={f.hint}
                options={f.options ?? []}
                value={String(values[f.key])}
                error={errors[f.key] || undefined}
                onChange={(e) => update(e.target.value)}
              />
            )
          }
          return (
            <TextField
              key={f.key}
              label={f.label}
              type={f.type ?? 'text'}
              required={f.required}
              maxLength={f.max}
              hint={f.hint}
              value={String(values[f.key])}
              error={errors[f.key] || undefined}
              onChange={(e) => update(e.target.value)}
            />
          )
        })}
        {children}
        <div className="adm-actions">
          <Button type="submit" loading={save.isPending} disabled={changed.length === 0 || save.throttle.locked}>
            Save changes
          </Button>
          {save.throttle.locked && <span className="adm-note">Too many requests. Try again in {save.throttle.secondsLeft}s.</span>}
        </div>
      </form>
      <ConfirmDialog
        open={confirm}
        title={needsConfirm?.confirm?.title ?? 'Save changes?'}
        description={needsConfirm?.confirm?.description}
        confirmLabel="Save changes"
        loading={save.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() => save.mutate()}
      />
    </Card>
  )
}
