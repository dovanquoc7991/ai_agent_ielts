import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { createAdminExamSet, uploadExamSetThumbnail } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useToast } from '../../components/ui'
import { errorText as adminErrorText, fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, useUnsavedChangesGuard } from '../../features/admin/ui'
import { useErrorText } from '../../features/exams/bankErrors'
import { ExamSetFields } from '../../features/exams/ExamSetFields'
import { ThumbnailPicker } from '../../features/exams/ThumbnailPicker'
import { emptySetValues, toSetBody, type SetValues } from '../../features/exams/setValues'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

export default function AdminExamSetFormPage() {
  const { t } = useT()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const [values, setValues] = useState<SetValues>(emptySetValues())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const toast = useToast()
  // The cover is uploaded right after the set is created (the upload needs the set id).
  const [thumbnail, setThumbnail] = useState<{ file: File; url: string } | null>(null)
  useEffect(() => () => {
    if (thumbnail) URL.revokeObjectURL(thumbnail.url)
  }, [thumbnail])
  const dirty = JSON.stringify(values) !== JSON.stringify(emptySetValues()) || thumbnail !== null
  const guard = useUnsavedChangesGuard(dirty)

  const create = useAdminMutation(
    async () => {
      const set = await createAdminExamSet(toSetBody(values, false))
      if (!thumbnail) return { set, thumbnailError: null }
      try {
        await uploadExamSetThumbnail(set.id, thumbnail.file)
        return { set, thumbnailError: null }
      } catch (err) {
        // The set exists: keep it and say what went wrong, the cover can be uploaded again on its page.
        return { set, thumbnailError: err }
      }
    },
    {
      success: t('exams.set.created'),
      onSuccess: ({ set, thumbnailError }) => {
        if (thumbnailError) toast.error(t('exams.set.thumbnailFailed', { reason: fieldErrors(thumbnailError).thumbnail ?? adminErrorText(thumbnailError) }))
        guard.allowNext()
        navigate(`/admin/exam-sets/${set.id}`, { replace: true })
      },
      onError: (err) => {
        setErrors(fieldErrors(err))
        setFormError(errorText(err))
      },
    },
  )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const found: Record<string, string> = {}
    const title = values.title.trim()
    if (title.length < 3) found.title = t('exams.errors.setTitle')
    if (values.kind !== 'FULL_MOCK' && values.skill === '') found.skill = t('exams.errors.setSkill')
    setErrors(found)
    const first = Object.keys(found)[0]
    if (first) {
      document.getElementById(`set-${first}`)?.focus()
      return
    }
    create.mutate()
  }

  return (
    <form onSubmit={submit} noValidate className="stack">
      {guard.node}
      <AdminSeo title={t('exams.create')} />
      <AdminPageHeader
        title={t('exams.create')}
        breadcrumb={[{ label: t('exams.title'), to: '/admin/exam-sets' }, { label: t('bank.passage.new') }]}
      />
      <FormAlert message={formError} />
      <Card as="section" padding="lg">
        <ExamSetFields
          values={values}
          onChange={(v) => {
            setErrors({})
            setValues(v)
          }}
          errors={errors}
          locked={false}
        />
      </Card>
      <Card as="section" padding="lg">
        <ThumbnailPicker
          previewUrl={thumbnail?.url ?? null}
          onPick={(file) => setThumbnail({ file, url: URL.createObjectURL(file) })}
          onRemove={() => setThumbnail(null)}
        />
      </Card>
      <div className="adm-sticky-bar">
        <Button type="submit" loading={create.isPending} disabled={create.throttle.locked}>
          {t('exams.create')}
        </Button>
        <Button variant="secondary" to="/admin/exam-sets">
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
