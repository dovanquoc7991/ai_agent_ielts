import type { MyPlan, PlanTier, QuotaKind, QuotaUsage } from '../api'

const LIMITS: Record<PlanTier, Record<QuotaKind, number | null>> = {
  FREE: { FULL_MOCK: 1, SKILL_TEST: 3, PART_TEST: 5 },
  PLUS: { FULL_MOCK: 30, SKILL_TEST: 50, PART_TEST: 70 },
  PREMIUM: { FULL_MOCK: null, SKILL_TEST: null, PART_TEST: null },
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
    quotas: { FULL_MOCK: quota('FULL_MOCK'), SKILL_TEST: quota('SKILL_TEST'), PART_TEST: quota('PART_TEST') },
    hearts: {
      daily_limit: tier === 'FREE' ? 5 : null,
      used_today: 0,
      remaining: tier === 'FREE' ? 5 : null,
      resets_at: tier === 'FREE' ? '2027-01-01T00:00:00+07:00' : null,
      timezone: 'Asia/Ho_Chi_Minh',
      next_heart_at: null,
      regen_minutes: tier === 'FREE' ? 60 : null,
      restore: tier === 'FREE' ? { eligible: true, restored_today: 0, restore_cap: 3, items: 8, need_correct: 7 } : null,
    },
  }
}

export const planReply = (plan: MyPlan) => ({ body: { data: plan } })
