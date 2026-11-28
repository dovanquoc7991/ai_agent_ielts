import { Check } from 'lucide-react'
import { useParams } from 'react-router'
import { isApiError, settingString, usePackage, type ApiPackage, type ApiPackageDetail } from '../api'
import { PageTransition } from '../components/motion/PageTransition'
import { Reveal } from '../components/motion/Reveal'
import { Badge } from '../components/ui/Badge'
import { Breadcrumb } from '../components/ui/Breadcrumb'
import { Button } from '../components/ui/Button'
import { cx } from '../components/ui/cx'
import { ErrorState } from '../components/ui/ErrorState'
import { PackageCard } from '../components/ui/PackageCard'
import { formatTests, formatValidity, typeLabel } from '../components/ui/packageFormat'
import { Skeleton, SkeletonRegion } from '../components/ui/Skeleton'
import { useBreakpoint } from '../components/ui/useMediaQuery'
import { FEATURES } from '../features/constants'
import { FaqSection } from '../features/faq/FaqSection'
import {
  PriceBlock,
  PurchasePanel,
  StickyPurchaseBar,
  ValidityConditions,
} from '../features/packages/DetailParts'
import { QueryError } from './QueryError'
import { useSiteInfo } from '../layouts/siteInfo'
import { Seo, breadcrumbLd, productLd } from '../seo'
import '../features/packages/packages.css'
import './pages.css'

const PRICE_BLOCK_ID = 'price-block'

function DetailSkeleton() {
  return (
    <div className="detail2__layout" aria-hidden="true">
      <div className="detail2__head">
        <Skeleton variant="text" width="40%" />
        <Skeleton variant="title" />
        <Skeleton variant="text" lines={2} />
      </div>
      <div className="detail2__aside">
        <Skeleton variant="rect" height={180} />
      </div>
      <div className="detail2__body">
        <Skeleton variant="text" lines={4} />
      </div>
    </div>
  )
}

function sortedFeatures(pkg: ApiPackageDetail) {
  // Highlighted first, otherwise the API order is preserved (stable sort).
  return [...pkg.features].sort((a, b) => Number(b.is_highlight) - Number(a.is_highlight))
}

function PackageDetail({ pkg, related }: { pkg: ApiPackageDetail; related: ApiPackage[] }) {
  const bp = useBreakpoint()
  const features = sortedFeatures(pkg)
  const tests = formatTests(pkg)
  return (
    <>
      <div className="detail2__layout">
        <div className="detail2__head">
          <Breadcrumb items={[{ label: 'Packages', to: '/packages' }, { label: pkg.name }]} />
          <div className="detail2__badges">
            <Badge tone="accent" uppercase>
              {typeLabel(pkg.type)}
            </Badge>
            {pkg.is_featured && <Badge tone="success">Recommended</Badge>}
          </div>
          <h1>{pkg.name}</h1>
          {pkg.short_description && <p className="detail2__lead">{pkg.short_description}</p>}
          <ul className="facts" aria-label="Package facts">
            {tests && <li>{tests}</li>}
            <li>{formatValidity(pkg.validity)}</li>
            <li>{typeLabel(pkg.type)}</li>
          </ul>
        </div>

        <aside className="detail2__aside" aria-label="Price and purchase">
          <div id={PRICE_BLOCK_ID} className="price-card">
            <PriceBlock pkg={pkg} variant="card" />
            <PurchasePanel pkg={pkg} variant="card" cartEnabled={FEATURES.cartEnabled} />
          </div>
        </aside>

        <div className="detail2__body">
          {features.length > 0 && (
            <section aria-labelledby="included-heading">
              <h2 id="included-heading">What is included</h2>
              <ul className="included">
                {features.map((f, i) => (
                  <li key={`${f.label}-${i}`} className={cx(f.is_highlight && 'is-highlight')}>
                    <Check size={18} aria-hidden="true" />
                    <span>{f.label}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {pkg.description && (
            <section aria-labelledby="about-heading">
              <h2 id="about-heading">About this package</h2>
              <p className="detail2__text">{pkg.description}</p>
            </section>
          )}
          {pkg.usage_restrictions && (
            <section className="restrictions" aria-labelledby="restrictions-heading">
              <h2 id="restrictions-heading">Usage restrictions</h2>
              <p>{pkg.usage_restrictions}</p>
            </section>
          )}
          <ValidityConditions pkg={pkg} />
          <FaqSection scope="packages" variant="detail" />
        </div>
      </div>

      {related.length > 0 && (
        <section className="related" aria-labelledby="related-heading">
          <h2 id="related-heading">Related packages</h2>
          <ul className="pkgs">
            {related.map((r, i) => (
              <Reveal as="li" key={r.id} index={i}>
                <PackageCard
                  pkg={r}
                  purchaseEnabled={FEATURES.cartEnabled}
                  density={bp === 'mobile' ? 'compact' : 'comfortable'}
                />
              </Reveal>
            ))}
          </ul>
        </section>
      )}

      <StickyPurchaseBar pkg={pkg} cartEnabled={FEATURES.cartEnabled} targetId={PRICE_BLOCK_ID} />
    </>
  )
}

export default function PackageDetailPage() {
  const { slug = '' } = useParams()
  const query = usePackage(slug)
  const pkg = query.data?.data
  const notFound = isApiError(query.error) && query.error.isNotFound

  const { siteName, settings } = useSiteInfo()
  const brandName = settingString(settings, 'site_name')

  return (
    <PageTransition>
      {notFound ? (
        <Seo title="Package not found" noindex canonicalPath={false} />
      ) : query.isError || !pkg ? (
        <Seo title="Package" noindex canonicalPath={false} />
      ) : (
        <Seo
          absoluteTitle={pkg.meta_title?.trim() || `${pkg.name} | IELTS Packages | ${siteName}`}
          description={pkg.meta_description?.trim() || pkg.short_description}
          canonicalPath={`/packages/${pkg.slug}`}
          jsonLd={[
            productLd(pkg, brandName),
            breadcrumbLd([
              { name: 'Home', path: '/' },
              { name: 'IELTS Packages', path: '/packages' },
              { name: pkg.name, path: `/packages/${pkg.slug}` },
            ]),
          ]}
        />
      )}
      <div className={cx('page', 'detail2', pkg && 'detail2--has-bar')}>
        <SkeletonRegion loading={query.isPending} label="Loading package" skeleton={<DetailSkeleton />}>
          {notFound ? (
            <ErrorState
              variant="404"
              title="Package not found"
              message="This package doesn't exist or is no longer available."
              actions={
                <Button variant="secondary" to="/packages">
                  Browse packages
                </Button>
              }
            />
          ) : query.isError ? (
            <>
              <Breadcrumb items={[{ label: 'Packages', to: '/packages' }, { label: 'Package' }]} />
              <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
            </>
          ) : (
            pkg && <PackageDetail pkg={pkg} related={query.data?.related ?? []} />
          )}
        </SkeletonRegion>
      </div>
    </PageTransition>
  )
}
