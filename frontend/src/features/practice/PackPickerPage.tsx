import { ChevronLeft } from 'lucide-react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { isApiError } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { useVocabPacks } from '../vocabulary/hooks'
import './practice.css'
import './vocabReview.css'

const HUB = '/dashboard/practice/vocabulary'

/**
 * `/dashboard/practice/vocabulary/:type`: no pack picker; goes straight to the roadmap of the pack practised last,
 * else the first pack. The old link `/ielts?level=basic` goes to the pack of that slug (the old level names).
 */
export default function PackPickerPage() {
  const { t } = useT()
  const { type = '' } = useParams()
  const [params] = useSearchParams()
  const packs = useVocabPacks(type)

  const list = packs.data?.packs ?? []
  // Only on data fetched for this visit: a cached `current_pack` may be out of date.
  if (packs.data && packs.isFetchedAfterMount && list.length > 0) {
    const legacy = params.get('level')?.toLowerCase()
    const target = list.find((p) => p.slug === legacy)?.slug ?? packs.data.current_pack ?? list[0].slug
    return <Navigate to={`${HUB}/${encodeURIComponent(type)}/${encodeURIComponent(target)}`} replace />
  }

  const back = (
    <Link to={HUB} className="vr-back">
      <ChevronLeft size={18} aria-hidden="true" />
      {t('vocabPacks.back')}
    </Link>
  )
  if (packs.isError && isApiError(packs.error) && packs.error.isNotFound) {
    return (
      <div className="vr-page practice-page">
        <Seo title={t('vocabRoadmap.title')} noindex canonicalPath={false} />
        {back}
        <ErrorState variant="404" title={t('vocabPacks.notFound')} message="" actions={<Button to={HUB} variant="secondary">{t('vocabPacks.back')}</Button>} />
      </div>
    )
  }

  return (
    <div className="vr-page practice-page">
      <Seo title={t('vocabRoadmap.title')} noindex canonicalPath={false} />
      {back}
      <Card as="section" className="vr-card" data-hue="teal" aria-labelledby="vp-title">
        <h1 id="vp-title" className="visually-hidden">{t('vocabRoadmap.title')}</h1>
        {packs.isPending || (list.length > 0 && !packs.isFetchedAfterMount) ? (
          <Skeleton height={420} />
        ) : packs.isError ? (
          <QueryError error={packs.error} onRetry={() => void packs.refetch()} retrying={packs.isFetching} />
        ) : (
          <EmptyState className="vr-empty" hideIcon title={t('vocabPacks.empty.title')} description={t('vocabPacks.empty.text')} action={<Button to={HUB} variant="secondary">{t('vocabPacks.back')}</Button>} />
        )}
      </Card>
    </div>
  )
}
