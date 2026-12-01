import type { MessageKey } from '../../i18n/types'

export type PlanKey = 'free' | 'plus' | 'premium'

export const PLAN_KEYS: PlanKey[] = ['free', 'plus', 'premium']

export const planCopyKeys: Record<PlanKey, { name: MessageKey; description: MessageKey }> = {
  free: { name: 'pricing.plans.free.name', description: 'pricing.plans.free.description' },
  plus: { name: 'pricing.plans.plus.name', description: 'pricing.plans.plus.description' },
  premium: { name: 'pricing.plans.premium.name', description: 'pricing.plans.premium.description' },
}

export const PRICES: Record<PlanKey, Record<'VND' | 'USD', Record<'monthly' | 'yearly', number>>> = {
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
