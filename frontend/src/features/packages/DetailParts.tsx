import { useEffect, useState } from 'react'
import { Info } from 'lucide-react'
import { Link } from 'react-router'
import type { ApiPackage } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { formatMoney } from '../../components/ui/money'
import { useBuyNow } from '../cart/usePurchase'
import { savingsAmount, validityLines } from './detailFormat'

/* ---------- Price ---------- */

export function PriceBlock({ pkg, variant }: { pkg: ApiPackage; variant: 'card' | 'bar' }) {
  const price = formatMoney(pkg.price.amount, pkg.price.currency)
  const was = pkg.original_price ? formatMoney(pkg.original_price.amount, pkg.original_price.currency) : null
  const save = savingsAmount(pkg)
  const label = `Price: ${price}${was ? `, was ${was}` : ''}`
  return (
    <div>
      <div className="price" role="group" aria-label={label}>
        <span className="price__amount">{price}</span>
        {was && (
          <s className="price__was">
            <span className="visually-hidden">Original price </span>
            {was}
          </s>
        )}
        {pkg.discount_percent != null && pkg.discount_percent > 0 && variant === 'card' && (
          <Badge tone="success">
            <span className="visually-hidden">Discount: </span>-{pkg.discount_percent}%
          </Badge>
        )}
      </div>
      {save !== null && variant === 'card' && (
        <p className="price__save">You save {formatMoney(save, pkg.price.currency)}</p>
      )}
    </div>
  )
}

/* ---------- Purchase ---------- */

export interface PurchasePanelProps {
  pkg: ApiPackage
  variant: 'card' | 'bar'
  purchaseEnabled: boolean
}

/** Buy now: straight to checkout for this one package. */
export function PurchasePanel({ pkg, variant, purchaseEnabled }: PurchasePanelProps) {
  const buyNow = useBuyNow()
  if (!purchaseEnabled) {
    return (
      <div className="purchase">
        <Button variant="secondary" fullWidth={variant === 'card'} to="/contact">
          Contact us about this package
        </Button>
      </div>
    )
  }
  return (
    <div className="purchase">
      <Button fullWidth onClick={() => buyNow(pkg.slug)}>
        Buy now
      </Button>
      {variant === 'card' && (
        <p className="purchase__note">
          <Info size={16} aria-hidden="true" />
          <span>
            Access activates once your payment is confirmed. <Link to="/refund-policy">Refund policy</Link>
          </span>
        </p>
      )}
      {variant === 'card' && (pkg.max_quantity_per_order ?? 1) > 1 && pkg.type === 'TEST_QUANTITY' && (
        <p className="purchase__note">Up to {pkg.max_quantity_per_order} per order</p>
      )}
    </div>
  )
}

/* ---------- Sticky mobile bar ---------- */

/** Appears below 640px once the price card has scrolled out above the viewport. */
export function StickyPurchaseBar({
  pkg,
  purchaseEnabled,
  targetId,
}: {
  pkg: ApiPackage
  purchaseEnabled: boolean
  targetId: string
}) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = document.getElementById(targetId)
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => {
      setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0)
    })
    io.observe(el)
    return () => io.disconnect()
  }, [targetId])

  useEffect(() => {
    const root = document.documentElement
    const prev = root.style.scrollPaddingBottom
    root.style.scrollPaddingBottom = '80px'
    return () => {
      root.style.scrollPaddingBottom = prev
    }
  }, [])

  return (
    <div role="region" aria-label="Purchase" className="sticky-bar" hidden={!visible} inert={!visible}>
      <div className="sticky-bar__price">
        <PriceBlock pkg={pkg} variant="bar" />
      </div>
      <PurchasePanel pkg={pkg} variant="bar" purchaseEnabled={purchaseEnabled} />
    </div>
  )
}

/* ---------- Validity conditions ---------- */

export function ValidityConditions({ pkg }: { pkg: ApiPackage }) {
  const lines = validityLines(pkg)
  if (lines.length === 0) return null
  return (
    <section aria-labelledby="validity-heading">
      <h2 id="validity-heading">Validity conditions</h2>
      <ul className="conditions">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </section>
  )
}
