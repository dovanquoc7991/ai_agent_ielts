import { createContext, useContext } from 'react'
import type { ApiPackage, Cart, CartAdjusted, CartCoupon, CartPackage, Money } from '../../api'

/** One cart line, identical shape for guest (local) and signed-in (server) carts. */
export interface CartLineView {
  /** Server cart item id; for guests the package id. */
  id: number
  package: CartPackage
  quantity: number
  /** Server-authoritative for signed-in users (never derived from `type` there). */
  maxQuantity: number
  quantityExceeded: boolean
  available: boolean
  /** null while a guest line's package is still loading or failed to load. */
  unitPrice: Money | null
  originalUnitPrice: Money | null
  lineTotal: Money | null
}

export type PurchasablePackage = Pick<ApiPackage, 'id' | 'slug' | 'name' | 'type' | 'max_quantity_per_order'>

export interface AddResult {
  result: 'added' | 'updated' | 'unchanged'
  adjusted: CartAdjusted[]
}

/** What a removal took out of the cart, so its own Undo can restore it. */
export interface RemovedLine {
  pkg: PurchasablePackage
  quantity: number
}

export interface CartApi {
  status: 'loading' | 'ready' | 'error'
  isGuest: boolean
  lines: CartLineView[]
  /** Sum of quantities. */
  count: number
  /** Signed-in: server totals. Guests: display-only sum of the live package prices (never submitted). */
  subtotal: Money | null
  discount: Money | null
  total: Money | null
  coupon: CartCoupon | null
  requiresPayment: boolean
  hasUnavailable: boolean
  /** A guest cart is being merged into the account right now, or failed and will be retried. */
  mergePending: boolean
  /** The last merge attempt failed (cart.v1 is kept); `retryMerge` tries again. */
  mergeFailed: boolean
  retryMerge: () => void
  /** Drops the unmergeable guest cart (cart.v1) and clears the merge failure. */
  discardGuestCart: () => void
  /** Line ids with a request in flight. */
  pendingLines: ReadonlySet<number>
  hasPackage: (packageId: number) => boolean
  add: (pkg: PurchasablePackage, quantity?: number) => Promise<AddResult>
  setQuantity: (lineId: number, quantity: number) => Promise<void>
  /** Resolves with a snapshot of the removed line (null if the line was not found). */
  remove: (lineId: number) => Promise<RemovedLine | null>
  undoRemove: (removed: RemovedLine) => Promise<void>
  applyCoupon: (code: string) => Promise<void>
  removeCoupon: () => Promise<void>
  refetch: () => void
  /** Replaces the cached server cart (checkout 409 carries the refreshed cart). */
  replaceServerCart: (cart: Cart) => void
}

export const CartContext = createContext<CartApi | null>(null)

export function useCart(): CartApi {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>')
  return ctx
}

export class CartFullError extends Error {
  constructor() {
    super('The cart is full.')
    this.name = 'CartFullError'
  }
}
