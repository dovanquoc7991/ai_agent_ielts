import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { createAdminCoupon, getAdminCoupon, isApiError, updateAdminCoupon, usePublicSettings, type AdminCoupon, type AdminCouponBody } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { RadioGroup, Switch, TextField } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { formatMoney } from '../../components/ui/money'
import { adminKeys } from '../../features/admin/keys'
import { fromMinor, toMinor } from '../../features/admin/money'
import { reasonText } from '../../features/admin/reasons'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, useUnsavedChangesGuard } from '../../features/admin/ui'
import '../pages.css'

interface Values {
  code: string
  description: string
  type: 'PERCENT' | 'FIXED'
  value: string
  starts_at: string
  ends_at: string
  usage_limit_total: string
  usage_limit_per_user: string
  is_active: boolean
}

const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const toIso = (local: string) => (local ? new Date(local).toISOString() : null)

// Server rules: dates after_or_equal:1970-01-02 and before:2038-01-19 (TIMESTAMP columns); limits are unsigned INT.
const MIN_DATE = Date.parse('1970-01-02T00:00:00Z')
const END_DATE = Date.parse('2038-01-19T00:00:00Z')
const MAX_USAGE_LIMIT = 4294967295
const inDateRange = (local: string) => {
  const t = new Date(local).getTime()
  return !Number.isNaN(t) && t >= MIN_DATE && t < END_DATE
}

function initialValues(c: AdminCoupon | null, currency: string): Values {
  if (!c) {
    return { code: '', description: '', type: 'PERCENT', value: '', starts_at: '', ends_at: '', usage_limit_total: '', usage_limit_per_user: '', is_active: true }
  }
  return {
    code: c.code,
    description: c.description ?? '',
    type: c.discount_type,
    value: c.discount_type === 'PERCENT' ? String(c.discount_value) : fromMinor(c.discount_value, currency),
    starts_at: toLocalInput(c.starts_at),
    ends_at: toLocalInput(c.ends_at),
    usage_limit_total: c.usage_limit_total === null ? '' : String(c.usage_limit_total),
    usage_limit_per_user: c.usage_limit_per_user === null ? '' : String(c.usage_limit_per_user),
    is_active: c.is_active,
  }
}

function validate(v: Values, currency: string): Record<string, string> {
  const e: Record<string, string> = {}
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(v.code.trim())) e.code = 'Use 3 to 64 letters, numbers, hyphens or underscores.'
  if (v.type === 'PERCENT') {
    const n = Number(v.value)
    if (!/^\d+$/.test(v.value.trim()) || n < 1 || n > 100) e.value = 'Enter a whole percentage from 1 to 100.'
  } else {
    const m = toMinor(v.value, currency)
    if (m === null || m < 1) e.value = 'Enter an amount above 0.'
  }
  for (const k of ['starts_at', 'ends_at'] as const) {
    if (v[k] && !inDateRange(v[k])) e[k] = 'Enter a date between 2 Jan 1970 and 18 Jan 2038.'
  }
  if (!e.starts_at && !e.ends_at && v.starts_at && v.ends_at && v.ends_at <= v.starts_at) e.ends_at = 'End must be after the start.'
  for (const k of ['usage_limit_total', 'usage_limit_per_user'] as const) {
    const n = Number(v[k])
    if (v[k].trim() !== '' && (!/^\d+$/.test(v[k].trim()) || n < 1 || n > MAX_USAGE_LIMIT)) e[k] = `Enter a whole number from 1 to ${MAX_USAGE_LIMIT}.`
  }
  return e
}

function CouponForm({ coupon, currency }: { coupon: AdminCoupon | null; currency: string }) {
  const navigate = useNavigate()
  const initial = useMemo(() => initialValues(coupon, currency), [coupon, currency])
  const [v, setV] = useState<Values>(initial)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const dirty = JSON.stringify(v) !== JSON.stringify(initial)
  const guard = useUnsavedChangesGuard(dirty)
  const used = (coupon?.usage.times_redeemed ?? 0) > 0
  // The server clears max_discount_amount when a coupon becomes FIXED.
  const dropsCap = coupon?.discount_type === 'PERCENT' && coupon.max_discount_amount !== null && v.type === 'FIXED'

  const set = <K extends keyof Values>(k: K, val: Values[K]) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: val }))
  }
  const errors: Record<string, string> = { ...(submitted ? validate(v, currency) : {}), ...Object.fromEntries(Object.entries(server).filter(([, m]) => m)) }

  const save = useAdminMutation(
    (body: AdminCouponBody) => (coupon ? updateAdminCoupon(coupon.id, body) : createAdminCoupon(body)),
    {
      success: coupon ? 'Changes saved.' : 'Coupon created.',
      onSuccess: (saved) => {
        // Edits remount the form from the refetched coupon (key includes updated_at).
        if (!coupon) {
          guard.allowNext()
          navigate(`/admin/coupons/${saved.id}`, { replace: true })
        }
      },
      onError: (err) => {
        const f = fieldErrors(err)
        setServer(f)
        if (isApiError(err) && err.reason === 'coupon_redeemed') setServer({ code: reasonText(err) ?? '' })
        else if (isApiError(err) && err.status === 409) setFormError(reasonText(err) ?? null)
        else if (isApiError(err) && err.status === 422) setFormError('Could not save the coupon. Check the highlighted fields.')
      },
    },
  )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    if (Object.keys(validate(v, currency)).length > 0) return
    const num = (s: string) => (s.trim() === '' ? null : Number(s))
    save.mutate({
      code: v.code.trim().toUpperCase(),
      description: v.description.trim() || null,
      discount_type: v.type,
      discount_value: v.type === 'PERCENT' ? Number(v.value) : (toMinor(v.value, currency) ?? 0),
      starts_at: toIso(v.starts_at),
      ends_at: toIso(v.ends_at),
      usage_limit_total: num(v.usage_limit_total),
      usage_limit_per_user: num(v.usage_limit_per_user),
      is_active: v.is_active,
    })
  }

  return (
    <form onSubmit={submit} noValidate className="stack" style={{ maxWidth: 640 }}>
      {guard.node}
      <AdminPageHeader
        title={coupon ? `Edit ${coupon.code}` : 'Create coupon'}
        breadcrumb={[{ label: 'Coupons', to: '/admin/coupons' }, { label: coupon ? 'Edit' : 'New' }]}
      />
      <FormAlert message={formError} />
      <Alert tone="info" role="none">
        One coupon per order. Applied to the subtotal, never below 0.
      </Alert>
      <Card padding="lg">
        <fieldset className="adm-fieldset">
          <legend>Coupon</legend>
          <TextField
            id="coupon-code"
            label="Code"
            required
            value={v.code}
            readOnly={used}
            error={errors.code}
            hint={used ? 'The code of a used coupon cannot change.' : 'Letters, numbers, hyphens. Saved in uppercase.'}
            onChange={(e) => set('code', e.target.value.toUpperCase())}
          />
          <TextField label="Description" value={v.description} error={errors.description} onChange={(e) => set('description', e.target.value)} />
          <RadioGroup
            legend="Discount type"
            name="discount_type"
            value={v.type}
            options={[{ value: 'PERCENT', label: 'Percent' }, { value: 'FIXED', label: 'Fixed amount' }]}
            onChange={(t) => set('type', t as Values['type'])}
          />
          <TextField
            id="coupon-value"
            label={v.type === 'PERCENT' ? 'Percent off' : 'Amount off'}
            required
            inputMode="decimal"
            value={v.value}
            error={errors.value}
            hint={dropsCap ? 'Fixed amount coupons have no maximum discount, so the current cap will be removed.' : undefined}
            rightSlot={<span>{v.type === 'PERCENT' ? '%' : currency}</span>}
            onChange={(e) => set('value', e.target.value)}
          />
          <div className="adm-grid2">
            <TextField label="Valid from" type="datetime-local" value={v.starts_at} error={errors.starts_at} onChange={(e) => set('starts_at', e.target.value)} />
            <TextField label="Valid until" type="datetime-local" value={v.ends_at} error={errors.ends_at} onChange={(e) => set('ends_at', e.target.value)} />
          </div>
          <div className="adm-grid2">
            <TextField
              label="Total usage limit"
              inputMode="numeric"
              value={v.usage_limit_total}
              error={errors.usage_limit_total}
              hint="Counts paid orders only. Empty means unlimited."
              onChange={(e) => set('usage_limit_total', e.target.value)}
            />
            <TextField
              label="Limit per customer"
              inputMode="numeric"
              value={v.usage_limit_per_user}
              error={errors.usage_limit_per_user}
              hint="Empty means 1 per customer."
              onChange={(e) => set('usage_limit_per_user', e.target.value)}
            />
          </div>
          <Switch label="Enabled" checked={v.is_active} onChange={(c) => set('is_active', c)} />
        </fieldset>
      </Card>
      {coupon && (
        <Card as="section" padding="lg">
          <h2>Usage</h2>
          {coupon.usage.times_redeemed === 0 ? (
            <p>Not used yet.</p>
          ) : (
            <dl className="adm-dl">
              <dt>Times used (paid orders)</dt>
              <dd>{coupon.usage.times_redeemed}</dd>
              <dt>Total discounted</dt>
              <dd>{formatMoney(coupon.usage.total_discount_amount, currency)}</dd>
              <dt>Remaining uses</dt>
              <dd>{coupon.usage.remaining ?? 'Unlimited'}</dd>
              <dt>Different customers</dt>
              <dd>{coupon.usage.unique_users}</dd>
            </dl>
          )}
        </Card>
      )}
      <div className="adm-sticky-bar">
        <Button type="submit" loading={save.isPending} disabled={(coupon !== null && !dirty) || save.throttle.locked}>
          {coupon ? 'Save changes' : 'Create coupon'}
        </Button>
        <Button variant="secondary" onClick={() => navigate('/admin/coupons')}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

export default function AdminCouponFormPage() {
  const { id } = useParams()
  const settings = usePublicSettings()
  const currency = typeof settings.data?.currency === 'string' && settings.data.currency ? settings.data.currency : 'USD'
  const query = useQuery({
    queryKey: adminKeys.detail('coupons', id ?? 'new'),
    queryFn: ({ signal }) => getAdminCoupon(id as string, signal),
    enabled: id !== undefined,
  })
  if (id !== undefined && query.isError) {
    const nf = isApiError(query.error) && query.error.status === 404
    return <ErrorState variant={nf ? '404' : 'inline'} title={nf ? 'Coupon not found' : undefined} onRetry={nf ? undefined : () => void query.refetch()} homeHref="/admin/coupons" />
  }
  if ((id !== undefined && query.isPending) || settings.isPending) {
    return (
      <div className="stack" aria-busy="true">
        <AdminSeo title="Coupon" />
        <Skeleton variant="card" height={320} />
      </div>
    )
  }
  return (
    <>
      <AdminSeo title={id ? 'Edit coupon' : 'Create coupon'} />
      <CouponForm key={query.data ? `${query.data.id}-${query.data.updated_at}-${query.data.usage.times_redeemed}-${query.data.state}-${currency}` : `new-${currency}`} coupon={query.data ?? null} currency={currency} />
    </>
  )
}
