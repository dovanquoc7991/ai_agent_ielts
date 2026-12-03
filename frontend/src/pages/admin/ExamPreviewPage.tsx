import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { previewAdminExamVersion, type ExamMode } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Checkbox, Select } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { useListParams } from '../../features/account/FilterBar'
import { adminKeys } from '../../features/admin/keys'
import { AdminPageHeader, AdminSeo } from '../../features/admin/ui'
import { MODES } from '../../features/exams/families'
import { MODE_KEY, enumOptions } from '../../features/exams/labels'
import { PreviewView } from '../../features/exams/PreviewView'
import { LoadError } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

const isMode = (v: string): v is ExamMode => (MODES as string[]).includes(v)

export default function AdminExamPreviewPage() {
  const { t } = useT()
  const { id = '', version = '' } = useParams()
  const number = Number.parseInt(version, 10)
  const { get, set } = useListParams()
  const mode = isMode(get('mode')) ? (get('mode') as ExamMode) : undefined
  const showKeys = get('keys') === '1'

  const query = useQuery({
    queryKey: adminKeys.detail('exam-preview', `${id}/${number}/${mode ?? 'default'}/${showKeys ? 1 : 0}`),
    queryFn: ({ signal }) => previewAdminExamVersion(id, number, { mode, include_keys: showKeys }, signal),
    enabled: Number.isInteger(number),
    // A preview is a live read of the saved draft: never serve a stale one.
    staleTime: 0,
    gcTime: 0,
  })
  const preview = query.data
  const title = preview ? t('exams.preview.title', { title: preview.exam.title, n: preview.exam.version }) : t('exams.preview.open')

  return (
    <div className="stack">
      <AdminSeo title={title} />
      <AdminPageHeader
        title={title}
        breadcrumb={[
          { label: t('exams.title'), to: '/admin/exam-sets' },
          { label: preview?.exam.title ?? '...', to: `/admin/exam-sets/${id}` },
          { label: t('exams.versionN', { n: number }), to: `/admin/exam-sets/${id}/versions/${number}` },
          { label: t('exams.preview.open') },
        ]}
        actions={
          <Button variant="primary" to={`/admin/exam-sets/${id}/versions/${number}/student-preview${mode ? `?mode=${mode}` : ''}`}>
            {t('exams.studentPreview.open')}
          </Button>
        }
      />
      <Alert tone="warning" role="none" title={t('exams.preview.bannerTitle')}>
        {t('exams.preview.bannerText')}
      </Alert>
      <div className="filters">
        <Select
          id="pv-mode"
          label={t('exams.preview.mode')}
          fieldClassName="filters__field"
          placeholder={t('bank.editor.choose')}
          options={enumOptions(preview?.exam.allowed_modes ?? MODES, MODE_KEY, t)}
          value={preview?.mode ?? mode ?? ''}
          onChange={(e) => set({ mode: e.target.value }, true)}
        />
        <Checkbox
          label={t('exams.preview.showKeys')}
          description={t('exams.preview.showKeysHint')}
          checked={showKeys}
          onChange={(e) => set({ keys: e.target.checked ? '1' : null }, true)}
        />
      </div>
      {query.isError ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : !preview ? (
        <Skeleton variant="stat" />
      ) : (
        <PreviewView preview={preview} showKeys={showKeys} />
      )}
    </div>
  )
}
