import { useEffect, useRef, useState } from 'react'
import { ShoppingCart } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { cx } from '../../components/ui/cx'
import { useCart } from './cartContext'
import { MiniCartDrawer } from './MiniCartDrawer'
import './cart.css'

export function cartLabel(count: number): string {
  return count === 0 ? 'Cart, empty' : `Cart, ${count} ${count === 1 ? 'item' : 'items'}`
}

/** Header cart: opens the mini cart; on /cart and /checkout it is a plain link to /cart. */
export function CartButton() {
  const cart = useCart()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [bump, setBump] = useState(false)
  const [message, setMessage] = useState('')
  const previous = useRef<number | null>(null)
  const ready = cart.status === 'ready'
  const count = cart.count

  // Announce and bump only when the count changes after the first ready render.
  useEffect(() => {
    if (!ready) return
    if (previous.current === null) {
      previous.current = count
      return
    }
    if (previous.current === count) return
    previous.current = count
    setBump(true)
    const t = window.setTimeout(() => {
      setBump(false)
      setMessage(`Cart updated, ${count} ${count === 1 ? 'item' : 'items'}`)
    }, 500)
    return () => window.clearTimeout(t)
  }, [count, ready])

  const asLink = pathname === '/cart' || pathname === '/checkout'
  const badge = count > 0 ? (count > 99 ? '99+' : String(count)) : null
  const content = (
    <>
      <ShoppingCart size={24} aria-hidden="true" />
      {badge && (
        <span className={cx('cartbtn__badge', bump && 'is-bump')} aria-hidden="true">
          {badge}
        </span>
      )}
    </>
  )

  return (
    <>
      {asLink ? (
        <Link
          to="/cart"
          className="cartbtn"
          aria-label={cartLabel(count)}
          aria-current={pathname === '/cart' ? 'page' : undefined}
        >
          {content}
        </Link>
      ) : (
        <button type="button" className="cartbtn" aria-label={cartLabel(count)} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          {content}
        </button>
      )}
      <span className="visually-hidden" role="status" aria-live="polite">
        {message}
      </span>
      {!asLink && <MiniCartDrawer open={open} onClose={() => setOpen(false)} />}
    </>
  )
}
