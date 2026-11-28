import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addCartItem,
  applyCartCoupon,
  getCart,
  getPackage,
  isApiError,
  mergeCart,
  queryKeys,
  removeCartCoupon,
  removeCartItem,
  setCartItemQuantity,
  type Cart,
  type CartItem,
  type CartResponse,
  type Money,
  type PackageDetailResponse,
} from '../../api'
import { useToastOptional } from '../../components/ui/toastContext'
import { useAuth } from '../auth/authContext'
import {
  CartContext,
  CartFullError,
  type AddResult,
  type CartApi,
  type CartLineView,
  type PurchasablePackage,
  type RemovedLine,
} from './cartContext'
import { clearGuestCart, GUEST_CART_KEY, GUEST_MAX_LINES, readGuestCart, writeGuestCart, type GuestItem } from './guestCart'

/** Guests have no server-computed max: use the package field (1 when unset, and always 1 for subscriptions). */
export function guestMaxQuantity(pkg: Pick<PurchasablePackage, 'type' | 'max_quantity_per_order'>): number {
  if (pkg.type === 'MONTHLY' || pkg.type === 'YEARLY') return 1
  return Math.max(1, pkg.max_quantity_per_order ?? 1)
}

function fromServerItem(item: CartItem): CartLineView {
  return {
    id: item.id,
    package: item.package,
    quantity: item.quantity,
    maxQuantity: item.max_quantity,
    quantityExceeded: item.quantity_exceeded,
    available: item.available,
    unitPrice: item.unit_price,
    originalUnitPrice: item.original_unit_price,
    lineTotal: item.line_total,
  }
}

const money = (amount: number, currency: string): Money => ({ amount, currency })

export function CartProvider({ children }: { children: ReactNode }) {
  const auth = useAuth()
  const qc = useQueryClient()
  const toast = useToastOptional()
  const authed = auth.status === 'authenticated'

  /* ---------- guest cart ---------- */
  const [guestItems, setGuestItems] = useState<GuestItem[]>(readGuestCart)
  const guestRef = useRef(guestItems)
  const commitGuest = useCallback((items: GuestItem[]) => {
    guestRef.current = items
    writeGuestCart(items)
    setGuestItems(items)
  }, [])

  // Cross-tab sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== GUEST_CART_KEY) return
      const next = readGuestCart()
      guestRef.current = next
      setGuestItems(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const guestQueries = useQueries({
    queries: guestItems.map((it) => ({
      queryKey: queryKeys.packages.detail(it.slug),
      queryFn: ({ signal }: { signal: AbortSignal }) => getPackage(it.slug, signal),
      staleTime: 60_000,
      enabled: !authed,
    })),
  })

  /* ---------- server cart ---------- */
  const serverQuery = useQuery({
    queryKey: queryKeys.cart.server,
    queryFn: ({ signal }) => getCart(signal).then((r) => r.data),
    enabled: authed,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  })

  const [pending, setPending] = useState<ReadonlySet<number>>(new Set())
  const withPending = useCallback(async <T,>(id: number, fn: () => Promise<T>): Promise<T> => {
    setPending((s) => new Set(s).add(id))
    try {
      return await fn()
    } finally {
      setPending((s) => {
        const n = new Set(s)
        n.delete(id)
        return n
      })
    }
  }, [])

  const storeServer = useCallback(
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

  /* ---------- merge at login (idempotent server side, so retries are safe) ---------- */
  const mergingRef = useRef(false)
  const [merging, setMerging] = useState(false)
  const [mergeFailed, setMergeFailed] = useState(false)
  const mergeToastedRef = useRef(false)

  const runMerge = useCallback(async () => {
    if (mergingRef.current) return
    const items = readGuestCart()
    if (items.length === 0) {
      // Nothing left to merge (e.g. another tab merged or cleared cart.v1): lift the checkout gate.
      setMergeFailed(false)
      mergeToastedRef.current = false
      return
    }
    mergingRef.current = true
    setMerging(true)
    try {
      const res = await mergeCart(items.map((i) => ({ package_id: i.package_id, quantity: i.quantity })))
      clearGuestCart()
      guestRef.current = []
      setGuestItems([])
      await qc.cancelQueries({ queryKey: queryKeys.cart.server })
      qc.setQueryData(queryKeys.cart.server, res.data)
      setMergeFailed(false)
      mergeToastedRef.current = false
      toast.success('Your cart was saved to your account.')
      const notes: string[] = []
      for (const a of res.adjusted ?? []) {
        notes.push(`${a.name} was reduced to ${a.applied} (the most you can order).`)
      }
      for (const d of res.dropped ?? []) {
        const name = qc.getQueryData<PackageDetailResponse>(queryKeys.packages.detail(d.slug))?.data.name ?? d.slug
        notes.push(
          d.reason === 'cart_full'
            ? `${name} could not be added because your cart is full.`
            : `${name} is no longer available and was removed.`,
        )
      }
      if (notes.length > 0) toast.info(`Some items in your cart changed: ${notes.join(' ')}`, { duration: 10_000 })
    } catch (err) {
      // Keep cart.v1 and retry later; a 401 is handled by the global session flow.
      if (!(isApiError(err) && err.status === 401)) {
        setMergeFailed(true)
        if (!mergeToastedRef.current) {
          mergeToastedRef.current = true
          toast.error("We couldn't save your cart to your account. We'll try again.")
        }
      }
    } finally {
      mergingRef.current = false
      setMerging(false)
    }
  }, [qc, toast])

  // A failure belongs to the session it happened in; never carry it into the next login.
  const [prevAuthed, setPrevAuthed] = useState(authed)
  if (prevAuthed !== authed) {
    setPrevAuthed(authed)
    if (!authed) setMergeFailed(false)
  }

  useEffect(() => {
    if (!authed) return
    mergeToastedRef.current = false
    void runMerge()
  }, [authed, runMerge])

  /** Gives up on a guest cart that cannot be merged, so the user can continue with the server cart. */
  const discardGuestCart = useCallback(() => {
    clearGuestCart()
    guestRef.current = []
    setGuestItems([])
    setMergeFailed(false)
    mergeToastedRef.current = false
  }, [])

  useEffect(() => {
    if (!authed || !mergeFailed) return
    const onFocus = () => void runMerge()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [authed, mergeFailed, runMerge])

  /* ---------- derived view ---------- */
  const serverCart = authed ? serverQuery.data : undefined

  const guestLines = useMemo<CartLineView[]>(
    () =>
      guestItems.map((it, i) => {
        const q = guestQueries[i]
        const pkg = q?.data?.data
        const failedGone = q?.isError === true && isApiError(q.error) && q.error.isNotFound
        const max = pkg ? guestMaxQuantity(pkg) : 1
        const quantity = Math.min(it.quantity, max)
        return {
          id: it.package_id,
          package: {
            id: it.package_id,
            slug: it.slug,
            name: pkg?.name ?? 'Package',
            type: pkg?.type ?? 'TEST_QUANTITY',
            tests_total: pkg?.tests_total ?? null,
            unlimited_tests: pkg?.unlimited_tests ?? false,
            validity: pkg?.validity ?? null,
          },
          quantity,
          maxQuantity: max,
          quantityExceeded: false,
          available: !failedGone,
          unitPrice: pkg?.price ?? null,
          originalUnitPrice: pkg?.original_price ?? null,
          lineTotal: pkg ? money(pkg.price.amount * quantity, pkg.price.currency) : null,
        }
      }),
    [guestItems, guestQueries],
  )

  const lines = useMemo(
    () => (serverCart ? serverCart.items.map(fromServerItem) : authed ? [] : guestLines),
    [serverCart, authed, guestLines],
  )

  const status: CartApi['status'] = authed
    ? serverQuery.isError && !serverCart
      ? 'error'
      : serverCart
        ? 'ready'
        : 'loading'
    : guestItems.length > 0 && guestQueries.some((q) => q.isPending)
      ? 'loading'
      : guestItems.length > 0 && guestQueries.every((q) => q.isError)
        ? 'error'
        : 'ready'

  const guestSum = useMemo(() => {
    const priced = guestLines.filter((l) => l.available)
    if (priced.length === 0 || priced.some((l) => !l.lineTotal)) return null
    return money(
      priced.reduce((n, l) => n + (l.lineTotal?.amount ?? 0), 0),
      priced[0].lineTotal!.currency,
    )
  }, [guestLines])

  const count = serverCart
    ? serverCart.items.reduce((n, i) => n + i.quantity, 0)
    : authed
      ? 0
      : guestItems.reduce((n, i) => n + i.quantity, 0)

  /* ---------- actions ---------- */
  const add = useCallback(
    async (pkg: PurchasablePackage, quantity = 1): Promise<AddResult> => {
      if (authed) {
        const res = await addCartItem({ package_id: pkg.id, quantity })
        storeServer(res)
        return { result: res.meta?.result ?? 'added', adjusted: res.adjusted ?? [] }
      }
      const items = [...guestRef.current]
      const max = guestMaxQuantity(pkg)
      const idx = items.findIndex((i) => i.package_id === pkg.id)
      if (idx >= 0) {
        const cur = items[idx]
        const wanted = cur.quantity + quantity
        const next = Math.min(max, wanted)
        if (next === cur.quantity) {
          return {
            result: 'unchanged',
            adjusted:
              max > 1
                ? [{ package_id: pkg.id, name: pkg.name, requested: wanted, applied: next, max }]
                : [],
          }
        }
        items[idx] = { ...cur, quantity: next }
        commitGuest(items)
        return {
          result: 'updated',
          adjusted: wanted > max ? [{ package_id: pkg.id, name: pkg.name, requested: wanted, applied: next, max }] : [],
        }
      }
      if (items.length >= GUEST_MAX_LINES) throw new CartFullError()
      items.push({ package_id: pkg.id, slug: pkg.slug, quantity: Math.min(max, quantity) })
      commitGuest(items)
      return { result: 'added', adjusted: [] }
    },
    [authed, commitGuest, storeServer],
  )

  const setQuantity = useCallback(
    async (lineId: number, quantity: number) => {
      if (authed) {
        await withPending(lineId, async () => storeServer(await setCartItemQuantity(lineId, quantity)))
        return
      }
      const line = guestLines.find((l) => l.id === lineId)
      const max = line?.maxQuantity ?? 1
      commitGuest(
        guestRef.current.map((i) => (i.package_id === lineId ? { ...i, quantity: Math.max(1, Math.min(max, quantity)) } : i)),
      )
    },
    [authed, commitGuest, guestLines, storeServer, withPending],
  )

  const remove = useCallback(
    async (lineId: number): Promise<RemovedLine | null> => {
      const line = lines.find((l) => l.id === lineId)
      const removed: RemovedLine | null = line
        ? {
            pkg: {
              id: line.package.id,
              slug: line.package.slug,
              name: line.package.name,
              type: line.package.type,
              max_quantity_per_order: line.maxQuantity,
            },
            quantity: line.quantity,
          }
        : null
      if (authed) {
        await withPending(lineId, async () => storeServer(await removeCartItem(lineId)))
        return removed
      }
      commitGuest(guestRef.current.filter((i) => i.package_id !== lineId))
      return removed
    },
    [authed, commitGuest, lines, storeServer, withPending],
  )

  const undoRemove = useCallback(
    async (removed: RemovedLine) => {
      await add(removed.pkg, removed.quantity)
    },
    [add],
  )

  const retryMerge = useCallback(() => void runMerge(), [runMerge])

  const applyCoupon = useCallback(
    async (code: string) => {
      storeServer(await applyCartCoupon(code))
    },
    [storeServer],
  )

  const removeCoupon = useCallback(async () => {
    storeServer(await removeCartCoupon())
  }, [storeServer])

  const refetch = useCallback(() => {
    if (authed) void serverQuery.refetch()
    else void Promise.all(guestQueries.map((q) => q.refetch()))
  }, [authed, serverQuery, guestQueries])

  const replaceServerCart = useCallback(
    (cart: Cart) => {
      qc.setQueryData(queryKeys.cart.server, cart)
    },
    [qc],
  )

  const hasPackage = useCallback(
    (packageId: number) =>
      serverCart
        ? serverCart.items.some((i) => i.package.id === packageId)
        : guestItems.some((i) => i.package_id === packageId),
    [serverCart, guestItems],
  )

  const value = useMemo<CartApi>(
    () => ({
      status,
      isGuest: !authed,
      lines,
      count,
      subtotal: serverCart ? serverCart.subtotal : guestSum,
      discount: serverCart ? serverCart.discount : null,
      total: serverCart ? serverCart.total : guestSum,
      coupon: serverCart?.coupon ?? null,
      requiresPayment: serverCart ? serverCart.requires_payment : true,
      hasUnavailable: serverCart ? serverCart.has_unavailable_items || serverCart.items.some((i) => !i.available) : guestLines.some((l) => !l.available),
      mergePending: authed && (merging || mergeFailed),
      mergeFailed: authed && mergeFailed && !merging,
      retryMerge,
      discardGuestCart,
      pendingLines: pending,
      hasPackage,
      add,
      setQuantity,
      remove,
      undoRemove,
      applyCoupon,
      removeCoupon,
      refetch,
      replaceServerCart,
    }),
    [
      status,
      authed,
      lines,
      count,
      serverCart,
      guestSum,
      guestLines,
      merging,
      mergeFailed,
      retryMerge,
      discardGuestCart,
      pending,
      hasPackage,
      add,
      setQuantity,
      remove,
      undoRemove,
      applyCoupon,
      removeCoupon,
      refetch,
      replaceServerCart,
    ],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
