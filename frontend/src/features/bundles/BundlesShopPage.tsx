import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Package } from 'lucide-react'
import { listBundles, type StudentBundle } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { countLines, daysLabel, pick } from './format'
import { bundleKeys } from './keys'
import './bundles.css'
import '../exam-player/exam-student.css'
import '../../pages/pages.css'
import '../account/account.css'

/** The cover image, or a quiet placeholder when there is none or it fails to load, so every card has the same shape. */
function BundleCover({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false)
  if (src && !failed) return <img className="bd-thumb" src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
  return (
    <div className="bd-thumb bd-thumb--empty" aria-hidden="true">
      <Package size={40} />
    </div>
  )
}

function BundleCard({ bundle }: { bundle: StudentBundle }) {
  const { t, locale, formatMoney, formatDate } = useT()
  const headingId = `bundle-${bundle.id}`
  const description = pick(locale, bundle.description_en, bundle.description_vi)
  return (
    <Card as="article" aria-labelledby={headingId} padding="none" className="bd-card">
      <BundleCover src={bundle.thumbnail_url} />
      <div className="bd-card__body">
        <div className="xs-card__badges">
          {bundle.is_trial && <Badge tone="success">{t('bundles.freeTrial')}</Badge>}
          {bundle.owned && bundle.expires_at && <Badge tone="info">{t('bundles.shop.owned', { date: formatDate(bundle.expires_at) })}</Badge>}
        </div>
        <h2 id={headingId} className="xs-card__title">
          {pick(locale, bundle.title_en, bundle.title_vi)}
        </h2>
        {description && <p className="bd-card__desc">{description}</p>}
        <ul className="bd-groups" aria-label={t('bundles.shop.includes')}>
          {countLines(t, bundle.tests_count, bundle.counts).map((line, i) => (
            <li key={line} className={i === 0 ? 'bd-groups__total' : undefined}>
              {line}
            </li>
          ))}
        </ul>
        <div className="bd-card__foot">
          <div className="bd-card__pricerow">
            <p className="bd-price">{bundle.price_amount === 0 ? t('bundles.freeTrial') : formatMoney(bundle.price_amount, bundle.currency)}</p>
            <p className="xs-card__meta">{daysLabel(t, bundle.validity_days)}</p>
          </div>
          <Button to={`/dashboard/bundles/${encodeURIComponent(bundle.slug)}`} variant="secondary" fullWidth aria-describedby={headingId}>
            {t('bundles.shop.view')}
          </Button>
        </div>
      </div>
    </Card>
  )
}

/** Published test packages to buy or claim as a free trial (ADR-023). */
export default function BundlesShopPage() {
  const { t } = useT()
  const query = useQuery({ queryKey: bundleKeys.list, queryFn: ({ signal }) => listBundles(signal), refetchOnMount: 'always' })
  const rows = query.data ?? []
  return (
    <div className="stack">
      <Seo title={t('bundles.shop.seoTitle')} noindex canonicalPath={false} />
      <div className="acct-head xs-head">
        <div>
          <h1>{t('bundles.shop.title')}</h1>
          <p>{t('bundles.shop.intro')}</p>
        </div>
        <Button to="/dashboard/my-bundles" variant="secondary" leftIcon={<Package size={16} aria-hidden="true" />}>
          {t('bundles.shop.mine')}
        </Button>
      </div>
      {query.isPending ? (
        <div className="xs-grid" role="status">
          <span className="visually-hidden">{t('common.loading')}</span>
          <Skeleton variant="card" />
          <Skeleton variant="card" />
          <Skeleton variant="card" />
        </div>
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('bundles.shop.empty')} description={t('bundles.shop.emptyText')} />
      ) : (
        <div className="xs-grid">
          {rows.map((b) => (
            <BundleCard key={b.id} bundle={b} />
          ))}
        </div>
      )}
    </div>
  )
}
