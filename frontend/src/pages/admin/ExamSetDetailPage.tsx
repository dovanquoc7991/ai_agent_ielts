import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import {
  archiveAdminExamSet,
  createAdminExamVersion,
  deleteAdminExamSet,
  getAdminExamSet,
  removeExamSetThumbnail,
  restoreAdminExamSet,
  updateAdminExamSet,
  uploadExamSetThumbnail,
  type AdminExamSet,
  type VersionSummary,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DataTable, type DataColumn, type RowAction } from '../../components/ui/DataTable'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { Switch } from '../../components/ui/fields'
import { adminKeys } from '../../features/admin/keys'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, formatDateTime, useUnsavedChangesGuard } from '../../features/admin/ui'
import { useErrorText } from '../../features/exams/bankErrors'
import { ExamSetFields } from '../../features/exams/ExamSetFields'
import { ThumbnailPicker } from '../../features/exams/ThumbnailPicker'
import { fromSet, toSetBody, type SetValues } from '../../features/exams/setValues'
import { LoadError, PublicationBadge } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

function SetDetail({ set }: { set: AdminExamSet }) {
  const { t } = useT()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const initial = useMemo(() => fromSet(set), [set])
  const [values, setValues] = useState<SetValues>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'archive' | 'restore' | 'delete' | 'thumbnail' | null>(null)
  const [thumbError, setThumbError] = useState<string | null>(null)
  const dirty = JSON.stringify(values) !== JSON.stringify(initial)
  const guard = useUnsavedChangesGuard(dirty)

  const versions = set.versions ?? []
  // Only the title can change once any version was published or archived (API: 409 exam_set_locked).
  const locked = versions.some((v) => v.status !== 'DRAFT')
  const draftVersion = versions.find((v) => v.status === 'DRAFT')
  const archived = set.status === 'ARCHIVED'

  const save = useAdminMutation(() => updateAdminExamSet(set.id, toSetBody(values, locked)), {
    success: t('exams.set.saved'),
    onError: (err) => {
      setErrors(fieldErrors(err))
      setFormError(errorText(err))
    },
  })
  const toggleArchive = useAdminMutation(() => (archived ? restoreAdminExamSet(set.id) : archiveAdminExamSet(set.id)), {
    success: archived ? t('exams.set.restored') : t('exams.set.archived'),
    onSuccess: () => setDialog(null),
    onError: (err) => {
      setDialog(null)
      setFormError(errorText(err))
    },
  })
  const remove = useAdminMutation(() => deleteAdminExamSet(set.id), {
    success: t('exams.set.deleted'),
    onSuccess: () => {
      guard.allowNext()
      navigate('/admin/exam-sets')
    },
    onError: (err) => {
      setDialog(null)
      setFormError(errorText(err))
    },
  })
  const uploadThumb = useAdminMutation((file: File) => uploadExamSetThumbnail(set.id, file), {
    success: t('exams.set.thumbnailUploaded'),
    onSuccess: () => setThumbError(null),
    onError: (err) => setThumbError(fieldErrors(err).thumbnail ?? errorText(err)),
  })
  const removeThumb = useAdminMutation(() => removeExamSetThumbnail(set.id), {
    success: t('exams.set.thumbnailRemoved'),
    onSuccess: () => setDialog(null),
    onError: (err) => {
      setDialog(null)
      setThumbError(errorText(err))
    },
  })
  const saleOnly = useAdminMutation((on: boolean) => updateAdminExamSet(set.id, { sale_only: on }), {
    success: t('exams.set.saleOnlySaved'),
    onError: (err) => setFormError(errorText(err)),
  })
  const newDraft = useAdminMutation(() => createAdminExamVersion(set.id), {
    success: t('exams.version.draftCreated'),
    onSuccess: (v) => navigate(`/admin/exam-sets/${set.id}/versions/${v.version}`),
    onError: (err) => setFormError(errorText(err)),
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setErrors({})
    if (values.title.trim().length < 3) {
      setErrors({ title: t('exams.errors.setTitle') })
      document.getElementById('set-title')?.focus()
      return
    }
    save.mutate()
  }

  const columns: DataColumn<VersionSummary>[] = [
    {
      key: 'version',
      header: t('exams.version.col'),
      priority: 1,
      isPrimary: true,
      render: (v) => (
        <>
          <Link to={`/admin/exam-sets/${set.id}/versions/${v.version}`}>{t('exams.versionN', { n: v.version })}</Link>{' '}
          {set.current_version?.version === v.version && <Badge tone="accent">{t('exams.version.current')}</Badge>}
        </>
      ),
    },
    { key: 'status', header: t('bank.col.status'), priority: 1, render: (v) => <PublicationBadge status={v.status} /> },
    { key: 'published', header: t('exams.version.publishedCol'), priority: 2, render: (v) => formatDateTime(v.published_at) },
  ]
  const actions = (v: VersionSummary): RowAction[] => [
    { label: v.status === 'DRAFT' ? t('exams.version.edit') : t('exams.version.view'), onSelect: () => navigate(`/admin/exam-sets/${set.id}/versions/${v.version}`) },
    { label: t('exams.preview.open'), onSelect: () => navigate(`/admin/exam-sets/${set.id}/versions/${v.version}/preview`) },
  ]

  return (
    <div className="stack">
      {guard.node}
      <AdminSeo title={set.title} />
      <AdminPageHeader
        title={set.title}
        breadcrumb={[{ label: t('exams.title'), to: '/admin/exam-sets' }, { label: set.title }]}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDialog(archived ? 'restore' : 'archive')}>
              {archived ? t('exams.set.restore') : t('exams.set.archive')}
            </Button>
            <Button variant="danger" onClick={() => setDialog('delete')}>
              {t('exams.set.delete')}
            </Button>
          </>
        }
      />
      <div className="ex-meta">
        <PublicationBadge status={set.status} />
        <span className="adm-note">{t('bank.updatedAt', { date: formatDateTime(set.updated_at) })}</span>
      </div>
      <FormAlert message={formError} />
      {archived && (
        <Alert tone="warning" role="none">
          {t('exams.set.archivedNote')}
        </Alert>
      )}
      <form onSubmit={submit} noValidate className="stack">
        <Card as="section" padding="lg">
          <ExamSetFields
            values={values}
            onChange={(v) => {
              setErrors({})
              setValues(v)
            }}
            errors={errors}
            locked={locked}
          />
        </Card>
        <div className="adm-actions">
          <Button type="submit" loading={save.isPending} disabled={!dirty || save.throttle.locked}>
            {t('bank.save')}
          </Button>
        </div>
      </form>
      <Card as="section" padding="lg">
        <Switch label={t('exams.set.saleOnly')} checked={set.sale_only === true} disabled={saleOnly.isPending || saleOnly.throttle.locked} onChange={(on) => saleOnly.mutate(on)} />
        <p className="adm-note">{t('exams.set.saleOnlyHint')}</p>
      </Card>
      <Card as="section" padding="lg">
        <ThumbnailPicker
          previewUrl={set.thumbnail_url ?? null}
          onPick={(file) => {
            setThumbError(null)
            uploadThumb.mutate(file)
          }}
          onRemove={() => setDialog('thumbnail')}
          busy={uploadThumb.isPending}
          disabled={uploadThumb.throttle.locked}
          error={thumbError}
        />
      </Card>
      <Card as="section" padding="lg">
        <div className="ex-q__head">
          <h2 className="ex-h">{t('exams.set.versions')}</h2>
          {draftVersion ? (
            <Button variant="secondary" to={`/admin/exam-sets/${set.id}/versions/${draftVersion.version}`}>
              {t('exams.version.openDraft', { n: draftVersion.version })}
            </Button>
          ) : (
            <Button loading={newDraft.isPending} onClick={() => newDraft.mutate()}>
              {t('exams.version.createDraft')}
            </Button>
          )}
        </div>
        <DataTable
          caption={t('exams.set.versions')}
          columns={columns}
          rows={[...versions].sort((a, b) => b.version - a.version)}
          rowKey={(v) => v.version}
          rowActions={actions}
          emptyState={<p className="adm-note">{t('exams.set.noVersions')}</p>}
        />
      </Card>
      <ConfirmDialog
        open={dialog === 'archive' || dialog === 'restore'}
        title={archived ? t('exams.set.restoreTitle') : t('exams.set.archiveTitle')}
        description={archived ? t('exams.set.restoreText') : t('exams.set.archiveText')}
        confirmLabel={archived ? t('exams.set.restore') : t('exams.set.archive')}
        cancelLabel={t('common.cancel')}
        destructive={!archived}
        loading={toggleArchive.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => toggleArchive.mutate()}
      />
      <ConfirmDialog
        open={dialog === 'thumbnail'}
        title={t('exams.set.thumbnailRemoveTitle')}
        description={t('exams.set.thumbnailRemoveText')}
        confirmLabel={t('exams.set.thumbnailRemove')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={removeThumb.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => removeThumb.mutate()}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title={t('exams.set.deleteTitle')}
        description={t('exams.set.deleteText')}
        confirmLabel={t('exams.set.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={remove.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => remove.mutate()}
      />
    </div>
  )
}

export default function AdminExamSetDetailPage() {
  const { id = '' } = useParams()
  const query = useQuery({ queryKey: adminKeys.detail('exam-sets', id), queryFn: ({ signal }) => getAdminExamSet(id, signal) })
  if (query.isPending) return <Skeleton variant="stat" />
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />
  return <SetDetail key={`${query.data.id}-${query.data.updated_at}`} set={query.data} />
}
