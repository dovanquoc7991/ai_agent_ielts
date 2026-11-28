import { useId } from 'react'
import { Check } from 'lucide-react'
import { Link } from 'react-router'
import type { ApiPackage } from '../../api'
import { Badge, ScoreChip } from './Badge'
import { Button } from './Button'
import { Card } from './Card'
import { cx } from './cx'
import { Skeleton } from './Skeleton'
import { formatMoney } from './money'
import { formatValidity, typeLabel } from './packageFormat'
import './card.css'

export interface PackageCardProps {
  /** Package in the API shape (docs/api-contract.md). Related items work too. */
  pkg: ApiPackage
  /** False until the cart exists: the only action is "View details". */
  purchaseEnabled?: boolean
  /** Compact trims padding and shows at most 3 features (use below 640px). */
  density?: 'comfortable' | 'compact'
  /** Forces the recommended look even when the data is not featured. */
  highlight?: boolean
  inCart?: boolean
  loading?: boolean
  /** Which purchase request is in flight (the other button is aria-disabled). */
  pending?: 'add' | 'buy' | null
  /** Only used when purchaseEnabled. */
  onAddToCart?: (pkg: ApiPackage) => void
  onBuyNow?: (pkg: ApiPackage) => void
  /** Detail route for a package. Defaults to /packages/{slug}. */
  detailHref?: (pkg: ApiPackage) => string
  cartHref?: string
}

const MAX_FEATURES = 4
const MAX_FEATURES_COMPACT = 3

export function PackageCard({
  pkg,
  purchaseEnabled = false,
  density = 'comfortable',
  highlight,
  inCart,
  loading,
  pending = null,
  onAddToCart,
  onBuyNow,
  detailHref = (p) => `/packages/${p.slug}`,
  cartHref = '/cart',
}: PackageCardProps) {
  const nameId = useId()
  if (loading) {
    return (
      <Card as="div" className="pkg" aria-busy="true">
        <Skeleton variant="card" />
      </Card>
    )
  }
  const currency = pkg.price.currency
  const price = formatMoney(pkg.price.amount, currency)
  const was = pkg.original_price ? formatMoney(pkg.original_price.amount, pkg.original_price.currency) : null
  const priceLabel = `Price: ${price}${was ? `, was ${was}` : ''}`
  const limit = density === 'compact' ? MAX_FEATURES_COMPACT : MAX_FEATURES
  const shown = pkg.features.slice(0, limit)
  const more = pkg.features.length - shown.length
  const href = detailHref(pkg)
  const featured = pkg.is_featured || !!highlight
  const testsChip = pkg.unlimited_tests ? 'unlimited' : pkg.tests_total

  return (
    <Card
      as="article"
      variant={featured ? 'featured' : 'default'}
      padding={density === 'compact' ? 'sm' : 'md'}
      className={cx('pkg', density === 'compact' && 'pkg--compact')}
      aria-labelledby={nameId}
    >
      <div className="pkg__badges">
        <Badge tone="accent" uppercase>
          {typeLabel(pkg.type)}
        </Badge>
        {featured && <Badge tone="success">Recommended</Badge>}
      </div>
      <h3 id={nameId} className="pkg__name">
        <Link to={href}>{pkg.name}</Link>
      </h3>
      <p className="pkg__desc">{pkg.short_description}</p>
      <div className="pkg__meta">
        {testsChip != null && <ScoreChip value={testsChip} />}
        <span className="pkg__validity">{formatValidity(pkg.validity)}</span>
      </div>
      <div className="pkg__price" role="group" aria-label={priceLabel}>
        <span className="pkg__amount">{price}</span>
        {was && (
          <s className="pkg__was">
            <span className="visually-hidden">Original price </span>
            {was}
          </s>
        )}
        {pkg.discount_percent != null && pkg.discount_percent > 0 && (
          <Badge tone="success">
            <span className="visually-hidden">Discount: </span>-{pkg.discount_percent}%
          </Badge>
        )}
      </div>
      {shown.length > 0 && (
        <ul className="pkg__features">
          {shown.map((f, i) => (
            <li key={`${f.label}-${i}`}>
              <Check size={16} aria-hidden="true" />
              <span>{f.label}</span>
            </li>
          ))}
          {more > 0 && (
            <li className="pkg__more">
              <Link to={href}>+{more} more</Link>
            </li>
          )}
        </ul>
      )}
      {purchaseEnabled && pkg.type === 'TEST_QUANTITY' && (pkg.max_quantity_per_order ?? 1) > 1 && (
        <p className="pkg__limit">Up to {pkg.max_quantity_per_order} per order</p>
      )}
      <div className="pkg__actions">
        {purchaseEnabled ? (
          <>
            <Button
              fullWidth
              loading={pending === 'buy'}
              aria-disabled={pending === 'add' || undefined}
              onClick={() => (pending ? undefined : onBuyNow?.(pkg))}
            >
              Buy now
            </Button>
            {inCart ? (
              <>
                <Button variant="secondary" fullWidth disabled leftIcon={<Check size={16} />}>
                  In cart
                </Button>
                <Link className="pkg__link" to={cartHref}>
                  Go to cart
                </Link>
              </>
            ) : (
              <Button
                variant="secondary"
                fullWidth
                loading={pending === 'add'}
                aria-disabled={pending === 'buy' || undefined}
                onClick={() => (pending ? undefined : onAddToCart?.(pkg))}
              >
                Add to cart
              </Button>
            )}
            <Link className="pkg__link" to={href}>
              View details
            </Link>
          </>
        ) : (
          <Button fullWidth to={href}>
            View details
          </Button>
        )}
      </div>
    </Card>
  )
}
