import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { deleteAdminMedia, getAdminMedia, updateAdminMedia, type AdminMedia } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { TextField } from '../../components/ui/fields'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminKeys } from '../../features/admin/keys'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, formatDateTime, useUnsavedChangesGuard } from '../../features/admin/ui'
import { AuthorizedMedia } from '../../features/exams/AuthorizedMedia'
import { useErrorText } from '../../features/exams/bankErrors'
import { formatBytes } from '../../features/exams/format'
import { MEDIA_KIND_KEY, MEDIA_STATUS_KEY } from '../../features/exams/labels'
import { LoadError, OriginFields } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

interface Values {
  source: string
  confirm: boolean
  altEn: string
  altVi: string
}

const fromMedia = (m: AdminMedia): Values => ({
  source: m.source ?? '',
  confirm: m.original_content_confirmed_at !== null,
  altEn: m.alt_text?.en ?? '',
  altVi: m.alt_text?.vi ?? '',
})

function MediaDetail({ media }: { media: AdminMedia }) {
  const { t } = useT()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const initial = useMemo(() => fromMedia(media), [media])
  const [values, setValues] = useState<Values>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const dirty = JSON.stringify(values) !== JSON.stringify(initial)
  const guard = useUnsavedChangesGuard(dirty)
  const isImage = media.kind !== 'AUDIO'

  const save = useAdminMutation(
    () =>
      updateAdminMedia(media.id, {
        source: values.source.trim() === '' ? null : values.source.trim(),
        confirm_original: values.confirm,
        ...(isImage ? { alt_text: { en: values.altEn.trim(), vi: values.altVi.trim() } } : {}),
      }),
    {
      success: t('bank.media.saved'),
      onError: (err) => {
        setErrors(fieldErrors(err))
        setFormError(errorText(err))
      },
    },
  )
  const remove = useAdminMutation(() => deleteAdminMedia(media.id), {
    success: t('bank.media.deleted'),
    onSuccess: () => {
      guard.allowNext()
      navigate('/admin/question-bank?tab=media')
    },
    // 409 media_in_use: keep the dialog open and say why.
    onError: (err) => setDeleteError(errorText(err)),
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setErrors({})
    save.mutate()
  }
  const dims = media.width && media.height ? `${media.width} x ${media.height}` : null
  return (
    <div className="stack">
      {guard.node}
      <AdminSeo title={media.original_name} />
      <AdminPageHeader
        title={media.original_name}
        breadcrumb={[{ label: t('bank.title'), to: '/admin/question-bank?tab=media' }, { label: t('bank.tabs.media') }]}
        actions={
          <Button
            variant="danger"
            onClick={() => {
              setDeleteError(null)
              setDeleteOpen(true)
            }}
          >
            {t('bank.media.delete')}
          </Button>
        }
      />
      <div className="adm-cols adm-cols--detail">
        <div className="stack">
          <Card as="section" padding="lg">
            <h2 className="ex-h">{t('bank.media.preview')}</h2>
            <AuthorizedMedia id={media.id} kind={media.kind} alt={media.alt_text?.en || media.original_name} />
          </Card>
          <form onSubmit={submit} noValidate className="stack">
            <FormAlert message={formError} />
            <Card as="section" padding="lg">
              <div className="stack">
                {isImage && (
                  <fieldset className="adm-fieldset">
                    <legend>{t('bank.media.altLegend')}</legend>
                    <TextField id="mda-en" label={t('bank.media.altEn')} maxLength={255} value={values.altEn} error={errors['alt_text.en']} onChange={(e) => setValues({ ...values, altEn: e.target.value })} />
                    <TextField id="mda-vi" label={t('bank.media.altVi')} maxLength={255} value={values.altVi} error={errors['alt_text.vi']} onChange={(e) => setValues({ ...values, altVi: e.target.value })} />
                  </fieldset>
                )}
                <OriginFields
                  idPrefix="mda"
                  source={values.source}
                  confirmed={values.confirm}
                  onSource={(source) => setValues({ ...values, source })}
                  onConfirmed={(confirm) => setValues({ ...values, confirm })}
                  sourceError={errors.source}
                  confirmError={errors.confirm_original}
                />
              </div>
            </Card>
            <div className="adm-sticky-bar">
              <Button type="submit" loading={save.isPending} disabled={save.throttle.locked || !dirty}>
                {t('bank.save')}
              </Button>
              {dirty && <span className="adm-note">{t('bank.unsaved')}</span>}
            </div>
          </form>
        </div>
        <Card as="section" padding="lg">
          <h2 className="ex-h">{t('bank.media.details')}</h2>
          <dl className="adm-dl">
            <dt>{t('bank.col.kind')}</dt>
            <dd>{t(MEDIA_KIND_KEY[media.kind])}</dd>
            <dt>{t('bank.col.status')}</dt>
            <dd>
              <Badge tone={media.status === 'READY' ? 'success' : media.status === 'REJECTED' ? 'error' : 'neutral'}>{t(MEDIA_STATUS_KEY[media.status])}</Badge>
            </dd>
            <dt>{t('bank.media.mime')}</dt>
            <dd>{media.mime_type}</dd>
            <dt>{t('bank.col.size')}</dt>
            <dd>{formatBytes(media.size_bytes)}</dd>
            {dims && (
              <>
                <dt>{t('bank.media.dimensions')}</dt>
                <dd>{dims}</dd>
              </>
            )}
            {media.duration_ms !== null && (
              <>
                <dt>{t('bank.media.durationLabel')}</dt>
                <dd>{Math.round(media.duration_ms / 1000)} s</dd>
              </>
            )}
            <dt>{t('bank.media.uploadedBy')}</dt>
            <dd>{media.uploaded_by?.name ?? ''}</dd>
            <dt>{t('bank.col.uploaded')}</dt>
            <dd>{formatDateTime(media.created_at)}</dd>
            <dt>{t('bank.media.confirmedBy')}</dt>
            <dd>
              {media.original_content_confirmed_by
                ? `${media.original_content_confirmed_by.name} (${formatDateTime(media.original_content_confirmed_at)})`
                : t('bank.media.confirmedNo')}
            </dd>
            <dt>{t('bank.media.hash')}</dt>
            <dd className="adm-code">{media.sha256}</dd>
          </dl>
        </Card>
      </div>
      <ConfirmDialog
        open={deleteOpen}
        title={t('bank.media.deleteTitle')}
        description={t('bank.media.deleteText')}
        confirmLabel={t('bank.media.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={remove.isPending}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => remove.mutate()}
      >
        {deleteError && (
          <Alert tone="error" role="alert">
            {deleteError}
          </Alert>
        )}
      </ConfirmDialog>
    </div>
  )
}

export default function AdminMediaDetailPage() {
  const { id = '' } = useParams()
  const query = useQuery({ queryKey: adminKeys.detail('media', id), queryFn: ({ signal }) => getAdminMedia(id, signal) })
  if (query.isPending) return <Skeleton variant="stat" />
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />
  return <MediaDetail key={`${query.data.id}-${query.data.updated_at}`} media={query.data} />
}
