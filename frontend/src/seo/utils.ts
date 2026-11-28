/** Pure SEO helpers (no React). */

export const MAX_TITLE = 60
export const MAX_DESCRIPTION = 160

/** Public origin of the site: VITE_SITE_URL (no trailing slash) else the current origin. */
export function siteOrigin(): string {
  const env = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim()
  if (env) {
    try {
      const u = new URL(env)
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.origin
    } catch {
      /* fall through to the runtime origin */
    }
  }
  return typeof window === 'undefined' ? '' : window.location.origin
}

/** Absolute URL for a site path. Query and hash are never included. */
export function absoluteUrl(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] || '/'
  return `${siteOrigin()}${path.startsWith('/') ? path : `/${path}`}`
}

/** Truncates at a word boundary with an ellipsis so the result is at most `max` characters. */
export function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  const base = space > max * 0.5 ? cut.slice(0, space) : cut
  return `${base.replace(/[\s,.;:!?-]+$/, '')}…`
}

/**
 * Converts integer minor units to a decimal string using the currency's exponent
 * (e.g. 1999 USD -> "19.99", 1500 JPY -> "1500"). Integer arithmetic only.
 * Returns undefined for invalid currency codes or non-integer amounts.
 */
export function minorToDecimal(amount: number, currency: string): string | undefined {
  if (!Number.isSafeInteger(amount) || amount < 0) return undefined
  let digits: number
  try {
    digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits as number
  } catch {
    return undefined
  }
  if (digits === 0) return String(amount)
  const s = String(amount).padStart(digits + 1, '0')
  return `${s.slice(0, -digits)}.${s.slice(-digits)}`
}

/** JSON for a `<script type="application/ld+json">`: '<', '>', '&' and line separators escaped. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/ /g, '\\u2028')
    .replace(/ /g, '\\u2029')
}
