import type { Locale } from '../i18n/types'

/**
 * The single promotion shown in the public info bar: a full-width text strip above the header (one
 * static message, no rotation), centred on the brand gradient (`--grad-aurora`).
 *
 * To change it, edit `BANNER` below:
 * - `text`: the offer, per UI language. Keep it short (one line on desktop; it wraps on phones).
 * - `code`: optional coupon code, shown after the text in a dashed chip.
 * - `href`: optional. An internal path ("/packages") navigates in the app; an http(s) URL opens in a
 *   new tab. With an href the whole strip is the link.
 * Set `BANNER` to `null` to remove the strip entirely.
 */
export interface BannerConfig {
  text: Record<Locale, string>
  code?: string
  href?: string
}

/** Dummy promotion: replace with the real campaign offer. */
export const BANNER: BannerConfig | null = {
  text: {
    en: 'Spring sale — 20% off all packages. Use code',
    vi: 'Khuyến mãi mùa xuân — giảm 20% tất cả các gói. Dùng mã',
  },
  code: 'SPRING20',
  href: '/packages',
}
