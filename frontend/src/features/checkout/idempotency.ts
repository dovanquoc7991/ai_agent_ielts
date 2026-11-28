/**
 * Idempotency-Key for POST /checkout, kept in sessionStorage together with a fingerprint of what
 * is being ordered (cart lines + quantities + coupon + payment method). The same fingerprint
 * reuses the same key (double click, reload, timeout, retry after an unknown outcome); a changed
 * fingerprint gets a new key. Cleared on success (docs/design/commerce.md 7.4).
 */
const STORAGE_KEY = 'checkout-key'

interface Stored {
  fingerprint: string
  key: string
}

export function newKey(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  } catch {
    /* fall through */
  }
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function fingerprintOf(
  lines: { id: number; quantity: number }[],
  couponCode: string | null | undefined,
  method: string | null | undefined,
): string {
  const items = lines
    .map((l) => `${l.id}:${l.quantity}`)
    .sort()
    .join(',')
  return `${items}|${couponCode ?? ''}|${method ?? ''}`
}

function read(): Stored | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const v: unknown = JSON.parse(raw)
    if (typeof v === 'object' && v !== null) {
      const { fingerprint, key } = v as Record<string, unknown>
      if (typeof fingerprint === 'string' && typeof key === 'string' && key) return { fingerprint, key }
    }
  } catch {
    /* ignore */
  }
  return null
}

export function getIdempotencyKey(fingerprint: string): string {
  const stored = read()
  if (stored && stored.fingerprint === fingerprint) return stored.key
  const key = newKey()
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ fingerprint, key }))
  } catch {
    /* storage unavailable: the key still works for this attempt */
  }
  return key
}

export function clearIdempotencyKey(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}
