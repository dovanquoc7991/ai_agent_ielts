import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { createAdminExamSet } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, useUnsavedChangesGuard } from '../../features/admin/ui'
import { useErrorText } from '../../features/exams/bankErrors'
import { ExamSetFields } from '../../features/exams/ExamSetFields'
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
  const dirty = JSON.stringify(values) !== JSON.stringify(emptySetValues())
  const guard = useUnsavedChangesGuard(dirty)

  const create = useAdminMutation(() => createAdminExamSet(toSetBody(values, false)), {
    success: t('exams.set.created'),
    onSuccess: (set) => {
      guard.allowNext()
      navigate(`/admin/exam-sets/${set.id}`, { replace: true })
    },
    onError: (err) => {
      setErrors(fieldErrors(err))
      setFormError(errorText(err))
    },
  })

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
