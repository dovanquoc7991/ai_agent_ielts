import type { PlanTier, QuotaKind } from '../../api'
import type { MessageKey } from '../../i18n/types'

export type PlanKey = 'free' | 'plus' | 'premium'

export const PLAN_KEYS: PlanKey[] = ['free', 'plus', 'premium']

/** The pricing page. The API's `links.pricing` is `/pricing`, which the router redirects here. */
export const PRICING_PATH = '/packages'

export const planKeyOf = (tier: PlanTier): PlanKey => (tier === 'PREMIUM' ? 'premium' : tier === 'PLUS' ? 'plus' : 'free')

/**
 * Monthly exam quotas per plan (ADR-018), for the plan copy only: the server applies the real limits.
 * null = unlimited.
 */
export const PLAN_QUOTAS: Record<PlanKey, Record<QuotaKind, number | null>> = {
  free: { FULL_MOCK: 1, SKILL_TEST: 3, PART_TEST: 5 },
  plus: { FULL_MOCK: 30, SKILL_TEST: 50, PART_TEST: 70 },
  premium: { FULL_MOCK: null, SKILL_TEST: null, PART_TEST: null },
}

/** Basic vocabulary practice allowance per day (display copy only; the server enforces it). */
export const BASIC_VOCABULARY_DAILY = 5

export type Currency = 'VND' | 'USD'

/** Display currency of the placeholder prices: VND for Vietnamese browsers, otherwise USD. */
export function currencyFromBrowser(): Currency {
  const preferredLanguage = navigator.languages?.[0] ?? navigator.language
  return /^vi(?:-|$)/i.test(preferredLanguage) || /-VN(?:-|$)/i.test(preferredLanguage) ? 'VND' : 'USD'
}

export function formatPlanPrice(amount: number, currency: Currency): string {
  return new Intl.NumberFormat(currency === 'VND' ? 'vi-VN' : 'en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'VND' ? 0 : 2,
  }).format(amount)
}

export const planCopyKeys: Record<PlanKey, { name: MessageKey; description: MessageKey }> = {
  free: { name: 'pricing.plans.free.name', description: 'pricing.plans.free.description' },
  plus: { name: 'pricing.plans.plus.name', description: 'pricing.plans.plus.description' },
  premium: { name: 'pricing.plans.premium.name', description: 'pricing.plans.premium.description' },
}

export const PRICES: Record<PlanKey, Record<Currency, Record<'monthly' | 'yearly', number>>> = {
  free: {
    VND: { monthly: 0, yearly: 0 },
    USD: { monthly: 0, yearly: 0 },
  },
  plus: {
    VND: { monthly: 99_000, yearly: 990_000 },
    USD: { monthly: 4.99, yearly: 49.99 },
  },
  premium: {
    VND: { monthly: 199_000, yearly: 1_990_000 },
    USD: { monthly: 9.99, yearly: 99.99 },
  },
}
