import { useQuery } from '@tanstack/react-query'
import { listMyBundles, type MyBundle } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { daysLabel, pick, testsLabel } from './format'
import { bundleKeys } from './keys'
import './bundles.css'
import '../exam-player/exam-student.css'
import '../../pages/pages.css'
import '../account/account.css'

function MyBundleCard({ bundle }: { bundle: MyBundle }) {
  const { t, locale, formatDate } = useT()
  const headingId = `my-bundle-${bundle.grant_id}`
  const active = bundle.status === 'ACTIVE'
  const slug = encodeURIComponent(bundle.bundle.slug)
  return (
    <Card as="article" aria-labelledby={headingId} padding="lg" className="xs-card">
      <div className="xs-card__badges">
        <Badge tone={active ? 'success' : bundle.status === 'REVOKED' ? 'warning' : 'neutral'}>{t(`bundles.mine.status.${bundle.status}`)}</Badge>
        <Badge variant="outline">{t(`bundles.mine.source.${bundle.source}`)}</Badge>
      </div>
      <h2 id={headingId} className="xs-card__title">
        {pick(locale, bundle.bundle.title_en, bundle.bundle.title_vi)}
      </h2>
      <p className="xs-card__meta">{testsLabel(t, bundle.tests_count)}</p>
      <p className="xs-card__meta">
        {active ? t('bundles.shop.owned', { date: formatDate(bundle.expires_at) }) : t('bundles.shop.expired', { date: formatDate(bundle.revoked_at ?? bundle.expires_at) })}
        {' · '}
        {daysLabel(t, bundle.bundle.validity_days)}
      </p>
      <Button to={active ? '/dashboard/exams' : `/dashboard/bundles/${slug}`} variant={active ? 'primary' : 'secondary'} aria-describedby={headingId}>
        {active ? t('bundles.detail.openTests') : t('bundles.shop.view')}
      </Button>
    </Card>
  )
}

/** The learner's packages: active ones first, then ended ones with their expiry. */
export default function MyBundlesPage() {
  const { t } = useT()
  const query = useQuery({ queryKey: bundleKeys.mine, queryFn: ({ signal }) => listMyBundles(signal), refetchOnMount: 'always' })
  const rows = query.data ?? []
  const active = rows.filter((b) => b.status === 'ACTIVE')
  const ended = rows.filter((b) => b.status !== 'ACTIVE')
  return (
    <div className="stack">
      <Seo title={t('bundles.mine.seoTitle')} noindex canonicalPath={false} />
      <div className="acct-head xs-head">
        <div>
          <h1>{t('bundles.mine.title')}</h1>
          <p>{t('bundles.mine.intro')}</p>
        </div>
        <Button to="/dashboard/bundles" variant="secondary">
          {t('bundles.mine.browse')}
        </Button>
      </div>
      {query.isPending ? (
        <div className="xs-grid" role="status">
          <span className="visually-hidden">{t('common.loading')}</span>
          <Skeleton variant="card" />
          <Skeleton variant="card" />
        </div>
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('bundles.mine.noneActive')} description={t('bundles.mine.noneActiveText')} action={<Button to="/dashboard/bundles">{t('bundles.mine.browse')}</Button>} />
      ) : (
        <>
          {active.length > 0 && (
            <section aria-labelledby="mb-active" className="stack">
              <h2 id="mb-active">{t('bundles.mine.active')}</h2>
              <div className="xs-grid">
                {active.map((b) => (
                  <MyBundleCard key={b.grant_id} bundle={b} />
                ))}
              </div>
            </section>
          )}
          {ended.length > 0 && (
            <section aria-labelledby="mb-ended" className="stack">
              <h2 id="mb-ended">{t('bundles.mine.ended')}</h2>
              <div className="xs-grid">
                {ended.map((b) => (
                  <MyBundleCard key={b.grant_id} bundle={b} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
