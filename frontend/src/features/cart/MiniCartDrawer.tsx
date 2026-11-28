import { X } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { Modal } from '../../components/ui/Modal'
import { formatMoney } from '../../components/ui/money'
import { Skeleton } from '../../components/ui/Skeleton'
import { withNext } from '../auth/redirect'
import { useCart } from './cartContext'
import { useRemoveWithUndo } from './useRemoveWithUndo'
import './cart.css'

export function MiniCartDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cart = useCart()
  const removeWithUndo = useRemoveWithUndo()
  const empty = cart.status === 'ready' && cart.lines.length === 0
  const checkoutTo = cart.isGuest ? withNext('/login', '/checkout') : '/checkout'
  const subtotal = cart.subtotal ? formatMoney(cart.subtotal.amount, cart.subtotal.currency) : null

  return (
    <Modal open={open} onClose={onClose} title={`Your cart (${cart.count})`} size="sm" placement="end">
      {cart.status === 'loading' ? (
        <div aria-busy="true">
          <Skeleton variant="text" />
          <Skeleton variant="text" />
          <Skeleton variant="text" />
        </div>
      ) : cart.status === 'error' ? (
        <ErrorState variant="inline" title="We couldn't load your cart" onRetry={cart.refetch} />
      ) : empty ? (
        <EmptyState
          size="sm"
          title="Your cart is empty"
          description="Add a package to get started."
          headingLevel={3}
          action={
            <Button to="/packages" onClick={onClose}>
              Explore packages
            </Button>
          }
        />
      ) : (
        <>
          <ul className="mini__list">
            {cart.lines.map((l) => (
              <li key={l.id} className={l.available ? 'mini__line' : 'mini__line is-unavailable'}>
                <div className="mini__info">
                  <Link to={`/packages/${l.package.slug}`} onClick={onClose}>
                    {l.package.name}
                  </Link>
                  <span className="mini__qty">
                    {l.quantity} x {l.unitPrice ? formatMoney(l.unitPrice.amount, l.unitPrice.currency) : '--'}
                  </span>
                  {!l.available && <span className="mini__err">No longer available</span>}
                </div>
                <span className="num">{l.lineTotal ? formatMoney(l.lineTotal.amount, l.lineTotal.currency) : '--'}</span>
                <button
                  type="button"
                  className="mini__remove"
                  aria-label={`Remove ${l.package.name} from cart`}
                  disabled={cart.pendingLines.has(l.id)}
                  onClick={() => void removeWithUndo(l.id, l.package.name)}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <dl className="mini__subtotal">
            <dt>Subtotal</dt>
            <dd className="num">{subtotal ?? '--'}</dd>
          </dl>
          <div className="mini__actions">
            {cart.hasUnavailable ? (
              <Button fullWidth to="/cart" onClick={onClose}>
                Review cart
              </Button>
            ) : (
              <Button fullWidth to={checkoutTo} onClick={onClose}>
                Checkout
              </Button>
            )}
            <Button fullWidth variant="secondary" to="/cart" onClick={onClose}>
              View cart
            </Button>
          </div>
          {cart.isGuest && <p className="mini__hint">You&apos;ll log in or create an account to place your order.</p>}
        </>
      )}
    </Modal>
  )
}
