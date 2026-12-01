import { useCallback, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addCartItem,
  applyCartCoupon,
  clearCart,
  getCart,
  queryKeys,
  removeCartCoupon,
  setCartItemQuantity,
  type Cart,
  type CartResponse,
} from '../../api'
import { useToastOptional } from '../../components/ui/toastContext'

/**
 * The signed-in user's server cart, as used by checkout. "Buy now" replaces it with one package
 * (DELETE /cart, then POST /cart/items); checkout always orders the server cart.
 * `enabled: false` holds the fetch back while the cart is being replaced.
 */
export function useCheckoutCart({ enabled = true }: { enabled?: boolean } = {}) {
  const qc = useQueryClient()
  const toast = useToastOptional()
  const query = useQuery({
    queryKey: queryKeys.cart.server,
    queryFn: ({ signal }) => getCart(signal).then((r) => r.data),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  })
  const [pendingLines, setPendingLines] = useState<ReadonlySet<number>>(new Set())

  const store = useCallback(
    (res: CartResponse) => {
      const prevCode = qc.getQueryData<Cart>(queryKeys.cart.server)?.coupon?.code
      qc.setQueryData(queryKeys.cart.server, res.data)
      if (res.data.coupon_removed_reason) {
        toast.info(
          prevCode
            ? `Coupon ${prevCode} was removed because it no longer applies.`
            : 'Your coupon was removed because it no longer applies.',
        )
      }
    },
    [qc, toast],
  )

  /** Empties the cart, then adds one unit of the package. */
  const replaceWith = useCallback(
    async (packageId: number) => {
      // A GET that started before the replace must not overwrite the new cart.
      const cleared = await clearCart()
      await qc.cancelQueries({ queryKey: queryKeys.cart.server })
      // Cache the emptied cart first: if the add fails, checkout must not show the old lines.
      qc.setQueryData(queryKeys.cart.server, cleared.data)
      const res = await addCartItem({ package_id: packageId, quantity: 1 })
      await qc.cancelQueries({ queryKey: queryKeys.cart.server })
      qc.setQueryData(queryKeys.cart.server, res.data)
    },
    [qc],
  )

  const setQuantity = useCallback(
    async (lineId: number, quantity: number) => {
      setPendingLines((s) => new Set(s).add(lineId))
      try {
        store(await setCartItemQuantity(lineId, quantity))
      } finally {
        setPendingLines((s) => {
          const n = new Set(s)
          n.delete(lineId)
          return n
        })
      }
    },
    [store],
  )

  const applyCoupon = useCallback(async (code: string) => store(await applyCartCoupon(code)), [store])
  const removeCoupon = useCallback(async () => store(await removeCartCoupon()), [store])

  /** Replaces the cached cart (a checkout 409 carries the refreshed cart; success empties it). */
  const replaceCached = useCallback((cart: Cart) => qc.setQueryData(queryKeys.cart.server, cart), [qc])

  const cart = query.data
  const status: 'loading' | 'ready' | 'error' = cart ? 'ready' : query.isError ? 'error' : 'loading'
  return {
    status,
    cart,
    items: cart?.items ?? [],
    count: cart ? cart.items.reduce((n, i) => n + i.quantity, 0) : 0,
    hasUnavailable: cart ? cart.has_unavailable_items || cart.items.some((i) => !i.available) : false,
    pendingLines,
    refetch: query.refetch,
    replaceWith,
    setQuantity,
    applyCoupon,
    removeCoupon,
    replaceCached,
  }
}
