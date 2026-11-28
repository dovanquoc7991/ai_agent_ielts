import { Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { formatMoney } from '../../components/ui/money'
import { formatTests, formatValidity, typeLabel } from '../../components/ui/packageFormat'
import { QuantityStepper } from './QuantityStepper'
import type { CartLineView } from './cartContext'

export interface CartLineProps {
  line: CartLineView
  variant?: 'page' | 'checkout'
  onQuantity?: (lineId: number, quantity: number) => void
  onRemove?: (lineId: number) => void
  pending?: boolean
  error?: string | null
}

export function CartLine({ line, variant = 'page', onQuantity, onRemove, pending, error }: CartLineProps) {
  const { package: pkg, unitPrice, originalUnitPrice, lineTotal } = line
  const price = unitPrice ? formatMoney(unitPrice.amount, unitPrice.currency) : null
  const was = originalUnitPrice ? formatMoney(originalUnitPrice.amount, originalUnitPrice.currency) : null
  const priceLabel = price ? `Price: ${price}${was ? `, was ${was}` : ''}` : 'Price unavailable'
  const total = lineTotal ? formatMoney(lineTotal.amount, lineTotal.currency) : '--'

  if (variant === 'checkout') {
    return (
      <li className="cline cline--compact">
        <div className="cline__main">
          <span className="cline__name">{pkg.name}</span> <span className="cline__qty">x{line.quantity}</span>
          {!line.available && <p className="cline__err">This package is no longer available. Remove it from your cart to continue.</p>}
          {line.available && line.quantityExceeded && (
            <p className="cline__err">Quantity for {pkg.name} is above the maximum of {line.maxQuantity}.</p>
          )}
        </div>
        <span className="num">{total}</span>
      </li>
    )
  }

  const tests =
    line.quantity > 1 && !pkg.unlimited_tests && pkg.tests_total
      ? `Includes ${line.quantity * pkg.tests_total} tests`
      : formatTests(pkg)
  const meta = [tests, pkg.validity ? formatValidity(pkg.validity) : ''].filter(Boolean).join(' - ')

  return (
    <li className="cline" aria-busy={pending || undefined}>
      <div className="cline__main">
        <Badge tone="accent" uppercase>
          {typeLabel(pkg.type)}
        </Badge>
        <h2 className="cline__name">
          <Link to={`/packages/${pkg.slug}`}>{pkg.name}</Link>
        </h2>
        <div className="cline__price" role="group" aria-label={priceLabel}>
          {price ? (
            <>
              <span className="num">{price}</span>
              {was && (
                <s className="cline__was">
                  <span className="visually-hidden">Original price </span>
                  {was}
                </s>
              )}
            </>
          ) : (
            <span className="cline__muted">Price unavailable</span>
          )}
        </div>
        {meta && <p className="cline__meta">{meta}</p>}
        {!line.available && (
          <Alert tone="error" className="cline__alert">
            This package is no longer available. Remove it to continue.
          </Alert>
        )}
        {line.available && line.quantityExceeded && (
          <Alert tone="warning" className="cline__alert">
            The quantity is above the current maximum of {line.maxQuantity}. Lower it to continue.
          </Alert>
        )}
        {error && (
          <Alert tone="error" className="cline__alert">
            {error}
          </Alert>
        )}
      </div>
      <div className="cline__side">
        {line.available &&
          (line.maxQuantity > 1 ? (
            <QuantityStepper
              value={line.quantity}
              max={line.maxQuantity}
              label={pkg.name}
              disabled={pending}
              onChange={(n) => onQuantity?.(line.id, n)}
            />
          ) : (
            <p className="cline__fixedqty">Quantity: {line.quantity}</p>
          ))}
        <p className="cline__total num">
          {pending ? <span className="cline__muted">Updating...</span> : total}
        </p>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Trash2 size={16} />}
          aria-label={`Remove ${pkg.name} from cart`}
          disabled={pending}
          data-cart-remove=""
          onClick={() => onRemove?.(line.id)}
        >
          Remove
        </Button>
      </div>
    </li>
  )
}
