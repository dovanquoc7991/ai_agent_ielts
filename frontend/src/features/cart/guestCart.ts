/**
 * Guest cart in localStorage['cart.v1'] (docs/design/commerce.md section 3): package ids, slugs and
 * quantities only. Prices are always re-fetched. Corrupt or unknown-version JSON is discarded and
 * every storage access is wrapped, so private mode or a full disk never breaks the page.
 */
export const GUEST_CART_KEY = 'cart.v1'
export const GUEST_MAX_LINES = 20

export interface GuestItem {
  package_id: number
  slug: string
  quantity: number
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1

export function readGuestCart(): GuestItem[] {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return []
    const obj = parsed as { v?: unknown; items?: unknown }
    if (obj.v !== 1 || !Array.isArray(obj.items)) return []
    const seen = new Set<number>()
    const out: GuestItem[] = []
    for (const it of obj.items) {
      if (typeof it !== 'object' || it === null) continue
      const { package_id, slug, quantity } = it as Record<string, unknown>
      if (!isInt(package_id) || typeof slug !== 'string' || !slug || !isInt(quantity)) continue
      if (seen.has(package_id)) continue
      seen.add(package_id)
      out.push({ package_id, slug, quantity: Math.min(quantity, 1000) })
      if (out.length >= GUEST_MAX_LINES) break
    }
    return out
  } catch {
    return []
  }
}

export function writeGuestCart(items: GuestItem[]): void {
  try {
    if (items.length === 0) {
      localStorage.removeItem(GUEST_CART_KEY)
      return
    }
    localStorage.setItem(
      GUEST_CART_KEY,
      JSON.stringify({ v: 1, items, updated_at: new Date().toISOString() }),
    )
  } catch {
    /* storage unavailable: the in-memory state still works for this page view */
  }
}

export function clearGuestCart(): void {
  writeGuestCart([])
}
