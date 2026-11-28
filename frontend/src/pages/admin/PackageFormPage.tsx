import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import {
  createAdminPackage,
  getAdminPackage,
  isApiError,
  updateAdminPackage,
  usePublicSettings,
  type AdminPackage,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Select, Switch, TextField, Textarea } from '../../components/ui/fields'
import { ErrorState } from '../../components/ui/ErrorState'
import { FormErrorSummary } from '../../components/ui/FormErrorSummary'
import { PackageCard } from '../../components/ui/PackageCard'
import { Skeleton } from '../../components/ui/Skeleton'
import { discountPercent, toMinor } from '../../features/admin/money'
import { adminKeys } from '../../features/admin/keys'
import { FeaturesEditor } from '../../features/admin/FeaturesEditor'
import {
  TYPE_OPTIONS,
  UNIT_OPTIONS,
  applyTypeRules,
  emptyValues,
  fromPackage,
  isSubscription,
  previewPackage,
  slugify,
  toBody,
  validatePackage,
  type PackageFormValues,
} from '../../features/admin/packageForm'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, formatDateTime, useUnsavedChangesGuard } from '../../features/admin/ui'
import '../pages.css'

const STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
]

const FIELD_ORDER = ['name', 'slug', 'short_description', 'type', 'tests_total', 'validity_value', 'max_quantity_per_order', 'price', 'original_price', 'display_order']

interface FormProps {
  pkg: AdminPackage | null
  currency: string
}

function PackageForm({ pkg, currency }: FormProps) {
  const navigate = useNavigate()
  const initial = useMemo(() => (pkg ? fromPackage(pkg, currency) : emptyValues()), [pkg, currency])
  const [values, setValues] = useState<PackageFormValues>(initial)
  const [slugTouched, setSlugTouched] = useState(pkg !== null)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const summaryRef = useRef<HTMLDivElement>(null)

  const dirty = JSON.stringify(values) !== JSON.stringify(initial)
  const guard = useUnsavedChangesGuard(dirty)

  const set = <K extends keyof PackageFormValues>(key: K, value: PackageFormValues[K]) => {
    setServerErrors((s) => ({ ...s, [key]: '' }))
    setValues((v) => applyTypeRules({ ...v, [key]: value }))
  }

  const clientErrors = useMemo(() => validatePackage(values, currency), [values, currency])
  const errors = { ...(submitted ? clientErrors : {}), ...Object.fromEntries(Object.entries(serverErrors).filter(([, m]) => m)) }

  const save = useAdminMutation(
    (body: ReturnType<typeof toBody>) => (pkg ? updateAdminPackage(pkg.id, body) : createAdminPackage(body)),
    {
      public: true,
      success: pkg ? 'Changes saved.' : 'Package created.',
      onSuccess: (saved) => {
        // Edits remount the form from the refetched package (key includes updated_at).
        if (!pkg) {
          guard.allowNext()
          navigate(`/admin/packages/${saved.id}`, { replace: true })
        }
      },
      onError: (err) => {
        const fields = fieldErrors(err)
        setServerErrors(fields)
        if (isApiError(err) && err.status === 422) setFormError('Could not save the package. Check the highlighted fields.')
        else if (isApiError(err) && err.status === 409) setFormError(err.message)
      },
    },
  )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    const found = validatePackage(values, currency)
    if (Object.keys(found).length > 0) {
      const first = FIELD_ORDER.find((k) => found[k])
      if (Object.keys(found).length > 1) summaryRef.current?.focus()
      else if (first) document.getElementById(`pkg-${first}`)?.focus()
      return
    }
    save.mutate(toBody(values, currency))
  }

  const sub = isSubscription(values.type)
  const price = toMinor(values.price, currency)
  const orig = toMinor(values.original_price, currency)
  const discount = discountPercent(price, orig)
  const preview = useMemo(() => previewPackage(values, currency), [values, currency])
  const summary = Object.entries(errors)
    .filter(([, m]) => m)
    .map(([k, message]) => ({ fieldId: `pkg-${k}`, message: message as string }))
  const priceChanged = pkg !== null && values.status === 'ACTIVE' && pkg.price.amount !== (price ?? pkg.price.amount)

  return (
    <form onSubmit={submit} noValidate className="stack">
      {guard.node}
      <AdminPageHeader
        title={pkg ? `Edit ${pkg.name}` : 'Create package'}
        breadcrumb={[{ label: 'Packages', to: '/admin/packages' }, { label: pkg ? 'Edit' : 'New' }]}
      />
      {pkg && (
        <Alert tone="info" role="none">
          Edits do not change past orders. Existing orders keep the price and details they were bought with.
        </Alert>
      )}
      <FormAlert message={formError} />
      <FormErrorSummary ref={summaryRef} errors={submitted ? summary : []} />

      <div className="adm-cols adm-cols--form">
        <div className="stack">
          <Card as="section" padding="lg">
            <fieldset className="adm-fieldset">
              <legend>Basics</legend>
              <TextField
                id="pkg-name"
                label="Name"
                required
                maxLength={160}
                value={values.name}
                error={errors.name}
                onChange={(e) => {
                  const name = e.target.value
                  setValues((v) => ({ ...v, name, slug: slugTouched ? v.slug : slugify(name) }))
                }}
              />
              <TextField
                id="pkg-slug"
                label="Slug"
                value={values.slug}
                error={errors.slug}
                hint={`Page address: /packages/${values.slug || 'your-slug'}. Leave empty to generate it from the name.`}
                onChange={(e) => {
                  setSlugTouched(true)
                  set('slug', e.target.value)
                }}
              />
              <Textarea
                id="pkg-short_description"
                label="Short description"
                required
                rows={2}
                maxLength={300}
                value={values.short_description}
                error={errors.short_description}
                onChange={(e) => set('short_description', e.target.value)}
              />
              <Textarea
                id="pkg-description"
                label="Detailed description"
                hint="Plain text. Line breaks are kept."
                rows={5}
                maxLength={5000}
                value={values.description}
                error={errors.description}
                onChange={(e) => set('description', e.target.value)}
              />
              <Textarea
                id="pkg-usage_restrictions"
                label="Usage restrictions"
                rows={3}
                value={values.usage_restrictions}
                error={errors.usage_restrictions}
                onChange={(e) => set('usage_restrictions', e.target.value)}
              />
            </fieldset>
          </Card>

          <Card as="section" padding="lg">
            <fieldset className="adm-fieldset">
              <legend>Type and access</legend>
              <Select
                id="pkg-type"
                label="Type"
                required
                options={TYPE_OPTIONS}
                value={values.type}
                error={errors.type}
                onChange={(e) => set('type', e.target.value as PackageFormValues['type'])}
              />
              {sub && (
                <Alert tone="info" role="none">
                  Subscriptions always include unlimited tests, are limited to 1 per order and use a fixed unit (
                  {values.type === 'MONTHLY' ? 'months' : 'years'}).
                </Alert>
              )}
              {!sub && (
                <>
                  <Switch
                    label="Unlimited tests"
                    checked={values.unlimited_tests}
                    onChange={(c) => set('unlimited_tests', c)}
                  />
                  {!values.unlimited_tests && (
                    <TextField
                      id="pkg-tests_total"
                      label="Number of tests"
                      required
                      inputMode="numeric"
                      value={values.tests_total}
                      error={errors.tests_total}
                      onChange={(e) => set('tests_total', e.target.value)}
                    />
                  )}
                </>
              )}
              <div className="adm-grid2">
                <TextField
                  id="pkg-validity_value"
                  label="Validity"
                  required={sub || values.type === 'HYBRID'}
                  inputMode="numeric"
                  value={values.validity_value}
                  error={errors.validity_value}
                  hint={!sub && values.type !== 'HYBRID' && values.validity_value === '' ? 'Leave empty for no expiry.' : undefined}
                  onChange={(e) => set('validity_value', e.target.value)}
                />
                <Select
                  id="pkg-validity_unit"
                  label="Validity unit"
                  options={UNIT_OPTIONS}
                  value={values.validity_unit}
                  disabled={sub}
                  onChange={(e) => set('validity_unit', e.target.value as PackageFormValues['validity_unit'])}
                />
              </div>
              {values.type === 'HYBRID' && (
                <Switch
                  label="Access ends when the validity period ends"
                  checked={values.expires_with_duration}
                  onChange={(c) => set('expires_with_duration', c)}
                />
              )}
              <TextField
                id="pkg-max_quantity_per_order"
                label="Max quantity per order"
                inputMode="numeric"
                value={sub ? '1' : values.max_quantity_per_order}
                readOnly={sub}
                error={errors.max_quantity_per_order}
                hint={sub ? 'Subscriptions are limited to 1 per order.' : 'How many units a customer can buy in one order.'}
                onChange={(e) => set('max_quantity_per_order', e.target.value)}
              />
              <p className="adm-note">
                Same-type quantity packages add up. Time-based packages start after the current one expires.
                {!sub && values.validity_value === '' && ' Without a validity this package never expires.'}
              </p>
            </fieldset>
          </Card>

          <Card as="section" padding="lg">
            <fieldset className="adm-fieldset">
              <legend>Pricing</legend>
              <div className="adm-grid2">
                <TextField
                  id="pkg-price"
                  label="Price"
                  required
                  inputMode="decimal"
                  value={values.price}
                  error={errors.price}
                  rightSlot={<span>{currency}</span>}
                  hint={priceChanged ? 'Customers will see the new price immediately. Past orders are unaffected.' : undefined}
                  onChange={(e) => set('price', e.target.value)}
                />
                <TextField
                  id="pkg-original_price"
                  label="Original price"
                  inputMode="decimal"
                  value={values.original_price}
                  error={errors.original_price}
                  rightSlot={<span>{currency}</span>}
                  onChange={(e) => set('original_price', e.target.value)}
                />
              </div>
              <p className="adm-note" data-testid="discount">
                {discount !== null ? `Discount: ${discount}% off` : 'No discount'}. The discount is calculated from the price and the original price.
              </p>
            </fieldset>
          </Card>

          <Card as="section" padding="lg">
            <fieldset className="adm-fieldset">
              <legend>Features</legend>
              <FeaturesEditor value={values.features} onChange={(f) => set('features', f)} error={errors.features} />
            </fieldset>
          </Card>

          <Card as="section" padding="lg">
            <fieldset className="adm-fieldset">
              <legend>Visibility</legend>
              <Select
                id="pkg-status"
                label="Status"
                options={STATUS_OPTIONS}
                value={values.status}
                error={errors.status}
                onChange={(e) => set('status', e.target.value as PackageFormValues['status'])}
              />
              <Switch label="Featured" checked={values.is_featured} onChange={(c) => set('is_featured', c)} />
              <TextField
                id="pkg-display_order"
                label="Display order"
                inputMode="numeric"
                value={values.display_order}
                error={errors.display_order}
                hint="Lower numbers appear first."
                onChange={(e) => set('display_order', e.target.value)}
              />
              <TextField
                id="pkg-meta_title"
                label="Search title (SEO)"
                value={values.meta_title}
                error={errors.meta_title}
                onChange={(e) => set('meta_title', e.target.value)}
              />
              <Textarea
                id="pkg-meta_description"
                label="Search description (SEO)"
                rows={2}
                value={values.meta_description}
                error={errors.meta_description}
                onChange={(e) => set('meta_description', e.target.value)}
              />
            </fieldset>
          </Card>
        </div>

        <aside className="adm-sticky" aria-label="Preview">
          <p className="adm-note">Preview, updates as you type</p>
          <div inert>
            <PackageCard pkg={preview} />
          </div>
        </aside>
      </div>

      <div className="adm-sticky-bar">
        <Button type="submit" loading={save.isPending} disabled={(pkg !== null && !dirty) || save.throttle.locked}>
          {pkg ? 'Save changes' : 'Create package'}
        </Button>
        <Button variant="secondary" onClick={() => navigate('/admin/packages')}>
          Cancel
        </Button>
        {save.throttle.locked && <span className="adm-note">Too many requests. Try again in {save.throttle.secondsLeft}s.</span>}
        {pkg && (
          <span className="adm-note">
            Created {formatDateTime(pkg.created_at)}. Updated {formatDateTime(pkg.updated_at)}.
          </span>
        )}
      </div>
    </form>
  )
}

export default function PackageFormPage() {
  const { id } = useParams()
  const settings = usePublicSettings()
  const currency = typeof settings.data?.currency === 'string' && settings.data.currency ? settings.data.currency : 'USD'
  const query = useQuery({
    queryKey: adminKeys.detail('packages', id ?? 'new'),
    queryFn: ({ signal }) => getAdminPackage(id as string, signal),
    enabled: id !== undefined,
  })

  if (id !== undefined) {
    if (query.isError) {
      const notFound = isApiError(query.error) && query.error.status === 404
      return (
        <>
          <AdminSeo title="Package" />
          <ErrorState
            variant={notFound ? '404' : 'inline'}
            title={notFound ? 'Package not found' : undefined}
            onRetry={notFound ? undefined : () => void query.refetch()}
            homeHref="/admin/packages"
          />
        </>
      )
    }
    if (query.isPending) {
      return (
        <div className="stack" aria-busy="true">
          <AdminSeo title="Package" />
          <Skeleton variant="title" width="40%" />
          <Skeleton variant="card" height={320} />
        </div>
      )
    }
  }
  if (settings.isPending) {
    return (
      <div className="stack" aria-busy="true">
        <AdminSeo title="Package" />
        <Skeleton variant="title" width="40%" />
        <Skeleton variant="card" height={320} />
      </div>
    )
  }
  return (
    <>
      <AdminSeo title={id ? 'Edit package' : 'Create package'} />
      <PackageForm key={query.data ? `${query.data.id}-${query.data.updated_at}-${currency}` : `new-${currency}`} pkg={query.data ?? null} currency={currency} />
    </>
  )
}
