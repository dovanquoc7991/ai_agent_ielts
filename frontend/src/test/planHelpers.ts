import type { MyPlan, PlanTier, QuotaKind, QuotaUsage } from '../api'

const LIMITS: Record<PlanTier, Record<QuotaKind, number | null>> = {
  FREE: { FULL_MOCK: 1, PRACTICE: 3, PART_TEST: 5 },
  PLUS: { FULL_MOCK: 30, PRACTICE: 50, PART_TEST: 70 },
  PREMIUM: { FULL_MOCK: null, PRACTICE: null, PART_TEST: null },
}

/** A `GET /me/plan` body (ADR-018). `used` / `open` per kind default to 0; remaining is derived like the server does. */
export function makePlan(tier: PlanTier = 'FREE', usage: Partial<Record<QuotaKind, { used?: number; open?: number }>> = {}): MyPlan {
  const quota = (kind: QuotaKind): QuotaUsage => {
    const limit = LIMITS[tier][kind]
    const used = usage[kind]?.used ?? 0
    const open = usage[kind]?.open ?? 0
    return { limit, used, open, remaining: limit === null ? null : Math.max(0, limit - used - open) }
  }
  return {
    tier,
    resets_at: '2027-01-01T00:00:00+07:00',
    timezone: 'Asia/Ho_Chi_Minh',
    quotas: { FULL_MOCK: quota('FULL_MOCK'), PRACTICE: quota('PRACTICE'), PART_TEST: quota('PART_TEST') },
  }
}

export const planReply = (plan: MyPlan) => ({ body: { data: plan } })
