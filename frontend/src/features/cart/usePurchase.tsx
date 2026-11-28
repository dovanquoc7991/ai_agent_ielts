import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { isApiError } from '../../api'
import { PackageCard, type PackageCardProps } from '../../components/ui/PackageCard'
import { useToast } from '../../components/ui/toastContext'
import { withNext } from '../auth/redirect'
import { FEATURES } from '../constants'
import { CartFullError, useCart, type PurchasablePackage } from './cartContext'

export type PurchasePending = 'add' | 'buy' | null

export function addErrorText(err: unknown): string {
  if (err instanceof CartFullError || (isApiError(err) && err.reason === 'cart_full')) {
    return 'Your cart is full. Remove an item to add another.'
  }
  if (isApiError(err) && (err.status === 404 || err.status === 409 || err.reason === 'item_unavailable')) {
    return 'This package is no longer available.'
  }
  if (isApiError(err) && err.status === 429) return 'Too many requests. Try again in a moment.'
  return 'Could not add to cart. Try again.'
}

/** Add to cart / Buy now behaviour shared by cards and the detail page. */
export function usePurchase(pkg: PurchasablePackage) {
  const cart = useCart()
  const toast = useToast()
  const navigate = useNavigate()
  const [pending, setPending] = useState<PurchasePending>(null)
  const lock = useRef(false)
  const inCart = cart.hasPackage(pkg.id)

  const run = async (kind: 'add' | 'buy') => {
    if (lock.current) return
    lock.current = true
    setPending(kind)
    try {
      const res = inCart && kind === 'buy' ? null : await cart.add(pkg)
      if (kind === 'add' && res) {
        const action = { label: 'View cart', onClick: () => void navigate('/cart') }
        if (res.result === 'unchanged') toast.info('Already in your cart.', { action })
        else toast.success('Added to cart.', { action, duration: 5000 })
        for (const a of res.adjusted) {
          toast.info(`${a.name} was reduced to ${a.applied} (the most you can order).`)
        }
      }
      if (kind === 'buy') {
        if (cart.isGuest) {
          void navigate(withNext('/login', '/checkout'), { state: { notice: 'required' } })
        } else {
          void navigate('/checkout')
        }
      }
    } catch (err) {
      toast.error(addErrorText(err))
    } finally {
      lock.current = false
      setPending(null)
    }
  }

  return {
    inCart,
    pending,
    addToCart: () => run('add'),
    buyNow: () => run('buy'),
  }
}

type ConnectedProps = Omit<PackageCardProps, 'purchaseEnabled' | 'inCart' | 'pending' | 'onAddToCart' | 'onBuyNow'>

/** PackageCard wired to the cart. */
export function PurchasePackageCard(props: ConnectedProps) {
  const purchase = usePurchase(props.pkg)
  return (
    <PackageCard
      {...props}
      purchaseEnabled={FEATURES.cartEnabled}
      inCart={purchase.inCart}
      pending={purchase.pending}
      onAddToCart={() => void purchase.addToCart()}
      onBuyNow={() => void purchase.buyNow()}
    />
  )
}
