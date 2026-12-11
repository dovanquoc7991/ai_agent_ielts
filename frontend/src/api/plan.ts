import { api } from './client'

/** The learner's plan and monthly exam quotas (ADR-018, `GET /api/v1/me/plan`). */

export type PlanTier = 'FREE' | 'PLUS' | 'PREMIUM'
/** The kinds a quota is counted for. */
export type QuotaKind = 'FULL_MOCK' | 'SKILL_TEST' | 'PART_TEST'

export const QUOTA_KINDS: readonly QuotaKind[] = ['FULL_MOCK', 'SKILL_TEST', 'PART_TEST']

export interface QuotaUsage {
  /** null = unlimited. */
  limit: number | null
  /** Attempts counted this month. */
  used: number
  /** Unfinished attempts not counted yet (they hold a place until they count or end). */
  open: number
  /** null = unlimited. */
  remaining: number | null
}

export interface HeartsBalance {
  /** null = unlimited (PLUS/PREMIUM). */
  daily_limit: number | null
  used_today: number
  /** null = unlimited (PLUS/PREMIUM). */
  remaining: number | null
  /** Next reset in the supplied timezone; null = unlimited. */
  resets_at: string | null
  timezone: 'Asia/Ho_Chi_Minh'
}

export interface MyPlan {
  tier: PlanTier
  /** Start of the next quota month (ISO). */
  resets_at: string
  timezone: string
  quotas: Record<QuotaKind, QuotaUsage>
  hearts: HeartsBalance
}

export const getMyPlan = (signal?: AbortSignal) => api.get<{ data: MyPlan }>('/api/v1/me/plan', { signal }).then((r) => r.data)
