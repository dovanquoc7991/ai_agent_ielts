import type { CartItem } from '../../api'
import { formatMoney } from '../../components/ui/money'
import { QuantityStepper } from './QuantityStepper'

export interface CartLineProps {
  item: CartItem
  /** Shown only when the server allows more than one per order (decision #8). */
  onQuantity?: (lineId: number, quantity: number) => void
  pending?: boolean
  error?: string | null
}

/** One line of the order summary on checkout. */
export function CartLine({ item, onQuantity, pending, error }: CartLineProps) {
  const { package: pkg, line_total: lineTotal } = item
  const total = formatMoney(lineTotal.amount, lineTotal.currency)
  const stepper = item.available && item.max_quantity > 1 && onQuantity

  return (
    <li className="cline cline--compact" aria-busy={pending || undefined}>
      <div className="cline__main">
        <span>
          <span className="cline__name">{pkg.name}</span>
          {!stepper && <span className="cline__qty"> x{item.quantity}</span>}
        </span>
        {stepper && (
          <QuantityStepper
            value={item.quantity}
            max={item.max_quantity}
            label={pkg.name}
            disabled={pending}
            onChange={(n) => onQuantity(item.id, n)}
          />
        )}
        {!item.available && (
          <p className="cline__err">This package is no longer available. Choose another package to continue.</p>
        )}
        {item.available && item.quantity_exceeded && (
          <p className="cline__err">
            Quantity for {pkg.name} is above the maximum of {item.max_quantity}.
          </p>
        )}
        {error && <p className="cline__err">{error}</p>}
      </div>
      <span className="num">{pending ? <span className="cline__muted">Updating...</span> : total}</span>
    </li>
  )
}
