import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { previewAdminExamVersion, type ExamMode } from '../../api'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { useListParams } from '../../features/account/FilterBar'
import { adminKeys } from '../../features/admin/keys'
import { ExamPlayer } from '../../features/exam-player/ExamPlayer'
import { ExamPlayerLayout } from '../../features/exam-player/ExamPlayerLayout'
import { PreviewBanner } from '../../features/exam-player/PreviewBanner'
import { previewKeys, toPreviewAttempt, type PreviewMode } from '../../features/exam-player/previewAdapter'
import { usePreviewGrants } from '../../features/exam-player/previewGrants'
import { MODES } from '../../features/exams/families'
import { LoadError } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'

const isMode = (v: string): v is ExamMode => (MODES as string[]).includes(v)

/**
 * "Preview as student" (admin): the real exam player on the admin preview of one version. Read-only: answers live in
 * the browser, no attempt, entitlement or audio grant exists, nothing is saved. The answer keys are a separate switch
 * and load the preview again with `include_keys=1` (the server audits that read).
 */
export default function AdminExamStudentPreviewPage() {
  const { t } = useT()
  const { id = '', version = '' } = useParams()
  const number = Number.parseInt(version, 10)
  const { get, set } = useListParams()
  const mode = isMode(get('mode')) ? (get('mode') as ExamMode) : undefined
  const showKeys = get('keys') === '1'
  const exitTo = `/admin/exam-sets/${id}/versions/${number}`
  const grants = usePreviewGrants()

  const query = useQuery({
    queryKey: adminKeys.detail('exam-student-preview', `${id}/${number}/${mode ?? 'default'}`),
    queryFn: ({ signal }) => previewAdminExamVersion(id, number, { mode }, signal),
    enabled: Number.isInteger(number),
    // A preview is a live read of the saved draft: never serve a stale one.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const preview = query.data
  const keysQuery = useQuery({
    queryKey: adminKeys.detail('exam-student-preview', `${id}/${number}/${preview?.mode ?? 'default'}/keys`),
    queryFn: ({ signal }) => previewAdminExamVersion(id, number, { mode: preview?.mode, include_keys: true }, signal),
    enabled: showKeys && preview !== undefined,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })

  const attempt = useMemo(() => (preview ? toPreviewAttempt(preview) : null), [preview])
  const keys = useMemo(() => (keysQuery.data ? previewKeys(keysQuery.data) : null), [keysQuery.data])
  const seo = <Seo title={t('exams.studentPreview.seoTitle')} noindex canonicalPath={false} />

  if (!preview || !attempt) {
    return (
      <ExamPlayerLayout>
        {seo}
        {query.isError ? (
          <div className="xp-loading">
            <LoadError error={query.error} onRetry={() => void query.refetch()} />
            <Button to={exitTo} variant="secondary">
              {t('exams.studentPreview.exit')}
            </Button>
          </div>
        ) : (
          <div className="xp-loading" role="status">
            <span className="visually-hidden">{t('exam.player.loading')}</span>
            <Skeleton variant="title" width="40%" />
            <Skeleton variant="card" />
          </div>
        )}
      </ExamPlayerLayout>
    )
  }

  const player: PreviewMode = {
    grants,
    exitTo,
    banner: (session) => (
      <PreviewBanner
        session={session}
        exitTo={exitTo}
        mode={preview.mode}
        modes={preview.exam.allowed_modes}
        onMode={(next) => set({ mode: next })}
        showKeys={showKeys}
        onShowKeys={(on) => set({ keys: on ? '1' : null })}
        keys={keys}
        keysFailed={keysQuery.isError}
      />
    ),
  }
  return (
    <>
      {seo}
      <ExamPlayer key={`${preview.exam.id}-${preview.exam.version}-${preview.mode}`} attempt={attempt} clientId="preview" preview={player} />
    </>
  )
}
