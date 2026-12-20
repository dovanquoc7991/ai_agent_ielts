import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Circle } from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import {
  archiveAdminBundle,
  createAdminBundle,
  getAdminBundle,
  publishAdminBundle,
  removeAdminBundleThumbnail,
  uploadAdminBundleThumbnail,
  updateAdminBundle,
  type AdminBundle,
  type BundleBody,
  type BundleCurrency,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { Select, TextField, Textarea } from '../../../components/ui/fields'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { QueryError } from '../../../pages/QueryError'
import { ThumbnailPicker } from '../../exams/ThumbnailPicker'
import { bundleErrorText, publishIssues } from '../../bundles/format'
import { fromMinor, toMinor } from '../money'
import { adminKeys } from '../keys'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, useUnsavedChangesGuard } from '../ui'
import { BundleItemsPanel } from './BundleItemsPanel'
import { BundleLearnersPanel } from './BundleLearnersPanel'
import '../../bundles/bundles.css'
import '../../../pages/pages.css'

const CURRENCIES = ['VND', 'USD'] as const

interface FormValues {
  titleEn: string
  titleVi: string
  descEn: string
  descVi: string
  price: string
  currency: string
  days: string
}

const emptyValues: FormValues = { titleEn: '', titleVi: '', descEn: '', descVi: '', price: '0', currency: 'VND', days: '30' }

const valuesOf = (b: AdminBundle): FormValues => ({
  titleEn: b.title_en,
  titleVi: b.title_vi,
  descEn: b.description_en ?? '',
  descVi: b.description_vi ?? '',
  price: fromMinor(b.price_amount, b.currency),
  currency: b.currency as string,
  days: String(b.validity_days),
})

const parseDays = (v: string): number | null => (/^\d+$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= 3650 ? Number(v) : null)

/** Create / edit a bundle: details, publish checklist, test picker, items and learners. */
export default function AdminBundleFormPage() {
  const { id } = useParams()
  const query = useQuery({
    queryKey: adminKeys.detail('bundles', id ?? ''),
    queryFn: ({ signal }) => getAdminBundle(id ?? '', signal),
    enabled: id !== undefined,
  })
  const { t } = useT()
  if (id === undefined) return <BundleEditor bundle={null} />
  if (query.isPending) {
    return (
      <div className="stack" role="status">
        <span className="visually-hidden">{t('common.loading')}</span>
        <Skeleton variant="title" width="40%" />
        <Skeleton variant="card" />
      </div>
    )
  }
  if (query.isError) return <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
  return <BundleEditor bundle={query.data} />
}

function BundleEditor({ bundle }: { bundle: AdminBundle | null }) {
  const { t, formatMoney } = useT()
  const navigate = useNavigate()
  const [values, setValues] = useState<FormValues>(bundle ? valuesOf(bundle) : emptyValues)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const saved = bundle ? valuesOf(bundle) : emptyValues
  const dirty = JSON.stringify(values) !== JSON.stringify(saved)
  const guard = useUnsavedChangesGuard(dirty)
  const set = (patch: Partial<FormValues>) => setValues((v) => ({ ...v, ...patch }))

  const save = useAdminMutation(
    (body: BundleBody) => (bundle ? updateAdminBundle(bundle.id, body) : createAdminBundle(body)),
    {
      success: (_d, _v) => (bundle ? t('bundles.admin.form.saved') : t('bundles.admin.form.created')),
      onSuccess: (data) => {
        if (!bundle) {
          guard.allowNext()
          navigate(`/admin/bundles/${data.id}`, { replace: true })
        }
      },
      onError: (error) => {
        const fe = fieldErrors(error)
        setErrors({
          titleEn: fe.title_en ?? '',
          titleVi: fe.title_vi ?? '',
          price: fe.price_amount ?? '',
          days: fe.validity_days ?? '',
        })
        setFormError(Object.keys(fe).length > 0 ? null : bundleErrorText(t, error))
      },
    },
  )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (values.titleEn.trim().length < 3) next.titleEn = t('bundles.admin.form.titleRequired')
    const price = toMinor(values.price, values.currency)
    if (price === null) next.price = t('bundles.admin.form.priceInvalid')
    const days = parseDays(values.days)
    if (days === null) next.days = t('bundles.admin.form.daysInvalid')
    setErrors(next)
    setFormError(null)
    if (Object.keys(next).length > 0 || price === null || days === null) return
    save.mutate({
      title_en: values.titleEn.trim(),
      ...(values.titleVi.trim() !== '' ? { title_vi: values.titleVi.trim() } : {}),
      description_en: values.descEn.trim() || null,
      description_vi: values.descVi.trim() || null,
      price_amount: price,
      currency: values.currency as BundleCurrency,
      validity_days: days,
    })
  }

  const price = toMinor(values.price, values.currency)
  const priceChanged = bundle !== null && (values.price !== saved.price || values.days !== saved.days || values.currency !== saved.currency)
  const title = bundle ? t('bundles.admin.editTitle') : t('bundles.admin.createTitle')

  return (
    <div className="stack">
      <AdminSeo title={title} />
      {guard.node}
      <AdminPageHeader
        title={bundle ? bundle.title_en || title : title}
        breadcrumb={[{ label: t('bundles.admin.title'), to: '/admin/bundles' }, { label: title }]}
        actions={bundle ? <Badge tone={bundle.status === 'PUBLISHED' ? 'success' : bundle.status === 'ARCHIVED' ? 'warning' : 'neutral'}>{t(`bundles.status.${bundle.status}`)}</Badge> : undefined}
      />
      <Card padding="lg">
        <form className="stack" onSubmit={submit} noValidate>
          <FormAlert message={formError} />
          <div className="adm-grid2">
            <TextField label={t('bundles.admin.form.titleEn')} required maxLength={190} value={values.titleEn} error={errors.titleEn || undefined} onChange={(e) => set({ titleEn: e.target.value })} />
            <TextField label={t('bundles.admin.form.titleVi')} required maxLength={190} value={values.titleVi} error={errors.titleVi || undefined} onChange={(e) => set({ titleVi: e.target.value })} />
            <Textarea label={t('bundles.admin.form.descEn')} rows={3} value={values.descEn} onChange={(e) => set({ descEn: e.target.value })} />
            <Textarea label={t('bundles.admin.form.descVi')} rows={3} value={values.descVi} onChange={(e) => set({ descVi: e.target.value })} />
            <TextField
              label={t('bundles.admin.form.price')}
              required
              inputMode="decimal"
              value={values.price}
              hint={t('bundles.admin.form.priceHint')}
              error={errors.price || undefined}
              onChange={(e) => set({ price: e.target.value })}
            />
            <Select
              label={t('bundles.admin.form.currency')}
              options={CURRENCIES.map((c) => ({ value: c, label: c }))}
              value={values.currency}
              onChange={(e) => set({ currency: e.target.value })}
            />
            <TextField
              label={t('bundles.admin.form.days')}
              required
              inputMode="numeric"
              value={values.days}
              hint={t('bundles.admin.form.daysHint')}
              error={errors.days || undefined}
              onChange={(e) => set({ days: e.target.value })}
            />
          </div>
          {price === 0 && (
            <p className="adm-note" role="status">
              <Badge tone="success">{t('bundles.freeTrial')}</Badge> {t('bundles.admin.form.trialNote')}
            </p>
          )}
          {price !== null && price > 0 && <p className="adm-note">{formatMoney(price, values.currency)}</p>}
          {bundle && (priceChanged || bundle.learners_active > 0) && (
            <Alert tone="info">{t('bundles.admin.form.changeWarning')}</Alert>
          )}
          <div className="adm-actions">
            <Button type="submit" loading={save.isPending} disabled={save.isPending || save.throttle.locked || (bundle !== null && !dirty)}>
              {bundle ? t('bundles.admin.form.save') : t('bundles.admin.form.saveCreate')}
            </Button>
            <Button variant="secondary" to="/admin/bundles">
              {t('bundles.admin.back')}
            </Button>
          </div>
        </form>
      </Card>
      {bundle ? (
        <>
          <BundleThumbnail bundle={bundle} />
          <PublishPanel bundle={bundle} />
          <BundleItemsPanel bundle={bundle} />
          <BundleLearnersPanel bundle={bundle} />
        </>
      ) : (
        <Alert tone="info">{t('bundles.admin.form.addTestsAfter')}</Alert>
      )}
    </div>
  )
}

/** Checklist and status changes: publish needs a title in both languages, 1+ test and a duration of 1+ day. */
function PublishPanel({ bundle }: { bundle: AdminBundle }) {
  const { t } = useT()
  const [confirm, setConfirm] = useState<'publish' | 'archive' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [issues, setIssues] = useState<string[]>([])
  const current = bundle.counts.total
  const checks = [
    { ok: bundle.title_en.trim() !== '', label: t('bundles.admin.publish.hasTitle') },
    { ok: current >= 1, label: t('bundles.admin.publish.hasTests') },
    { ok: bundle.validity_days >= 1, label: t('bundles.admin.publish.hasDuration') },
  ]
  const ready = checks.every((c) => c.ok)
  const mutation = useAdminMutation((kind: 'publish' | 'archive') => (kind === 'publish' ? publishAdminBundle(bundle.id) : archiveAdminBundle(bundle.id)), {
    success: (_d, kind) => (kind === 'publish' ? t('bundles.admin.publish.publishedNote') : t('bundles.admin.publish.archivedNote')),
    onSuccess: () => setConfirm(null),
    onError: (e) => {
      setConfirm(null)
      setError(bundleErrorText(t, e))
      setIssues(publishIssues(e))
    },
  })
  return (
    <Card padding="lg" as="section" aria-labelledby="bundle-publish">
      <div className="stack">
        <h2 id="bundle-publish">{t('bundles.admin.publish.checklist')}</h2>
        <ul className="adm-rows">
          {checks.map((c) => (
            <li key={c.label} className="adm-row">
              {c.ok ? <Check size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
              <span>{c.label}</span>
              <span className="visually-hidden">{c.ok ? t('bundles.admin.publish.done') : t('bundles.admin.publish.todo')}</span>
            </li>
          ))}
        </ul>
        <FormAlert message={error} />
        {issues.length > 0 && (
          <ul className="adm-note">
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
        {bundle.status === 'ARCHIVED' && <p className="adm-note">{t('bundles.admin.publish.archivedNote')}</p>}
        <div className="adm-actions">
          {bundle.status !== 'PUBLISHED' && (
            <Button onClick={() => { setError(null); setIssues([]); setConfirm('publish') }} disabled={!ready}>
              {bundle.status === 'ARCHIVED' ? t('bundles.admin.publish.republish') : t('bundles.admin.publish.publish')}
            </Button>
          )}
          {bundle.status === 'PUBLISHED' && (
            <Button variant="danger" onClick={() => { setError(null); setConfirm('archive') }}>
              {t('bundles.admin.publish.archive')}
            </Button>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirm === 'publish'}
        title={t('bundles.admin.publish.publishTitle')}
        description={t('bundles.admin.publish.publishText')}
        confirmLabel={t('bundles.admin.publish.publish')}
        loading={mutation.isPending}
        onConfirm={() => mutation.mutate('publish')}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'archive'}
        title={t('bundles.admin.publish.archiveTitle')}
        description={t('bundles.admin.publish.archiveText')}
        confirmLabel={t('bundles.admin.publish.archive')}
        destructive
        loading={mutation.isPending}
        onConfirm={() => mutation.mutate('archive')}
        onCancel={() => setConfirm(null)}
      />
    </Card>
  )
}

/** Cover image of the bundle (PNG or JPEG up to 2 MB); saved as soon as a file is picked. */
function BundleThumbnail({ bundle }: { bundle: AdminBundle }) {
  const { t } = useT()
  const [error, setError] = useState<string | null>(null)
  const upload = useAdminMutation((file: File) => uploadAdminBundleThumbnail(bundle.id, file), {
    success: t('exams.set.thumbnailUploaded'),
    onSuccess: () => setError(null),
    onError: (e) => setError(fieldErrors(e).thumbnail ?? bundleErrorText(t, e)),
  })
  const remove = useAdminMutation(() => removeAdminBundleThumbnail(bundle.id), {
    success: t('exams.set.thumbnailRemoved'),
    onError: (e) => setError(bundleErrorText(t, e)),
  })
  return (
    <Card padding="lg" as="section">
      <ThumbnailPicker
        previewUrl={bundle.thumbnail_url}
        onPick={(file) => {
          setError(null)
          upload.mutate(file)
        }}
        onRemove={() => remove.mutate()}
        busy={upload.isPending || remove.isPending}
        disabled={upload.throttle.locked}
        error={error}
      />
    </Card>
  )
}
