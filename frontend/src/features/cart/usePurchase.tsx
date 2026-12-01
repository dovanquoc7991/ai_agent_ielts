import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { isApiError } from '../../api'
import { PackageCard, type PackageCardProps } from '../../components/ui/PackageCard'
import { useAuth } from '../auth/authContext'
import { authHref } from '../auth/authDialogUrl'
import { FEATURES } from '../constants'

/** Checkout for exactly one package: the page replaces the server cart with it. */
export function checkoutHref(slug: string): string {
  return `/checkout?package=${encodeURIComponent(slug)}`
}

/** Text for a failed Buy now (the package could not be resolved or put in the cart). */
export function addErrorText(err: unknown): string {
  if (isApiError(err) && (err.status === 404 || err.status === 409 || err.reason === 'item_unavailable')) {
    return 'This package is no longer available.'
  }
  if (isApiError(err) && err.status === 429) return 'Too many requests. Try again in a moment.'
  return "We couldn't start checkout for this package. Try again."
}

/** Buy now: straight to checkout for one package; guests sign in first (auth dialog) and continue. */
export function useBuyNow() {
  const auth = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const authed = auth.status === 'authenticated'
  return useCallback(
    (slug: string) => {
      const target = checkoutHref(slug)
      if (authed) void navigate(target)
      // Guests sign in in the dialog over this page, then continue to checkout.
      else void navigate(authHref(location, 'login', target), { state: { notice: 'required' }, preventScrollReset: true })
    },
    [authed, navigate, location],
  )
}

type ConnectedProps = Omit<PackageCardProps, 'purchaseEnabled' | 'onBuyNow'>

/** PackageCard wired to Buy now. */
export function PurchasePackageCard(props: ConnectedProps) {
  const buyNow = useBuyNow()
  return <PackageCard {...props} purchaseEnabled={FEATURES.purchaseEnabled} onBuyNow={(p) => buyNow(p.slug)} />
}
