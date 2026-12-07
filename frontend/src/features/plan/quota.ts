import type { MyPlan, PlanTier, QuotaKind, QuotaUsage } from '../../api'
import { QUOTA_KINDS } from '../../api'

/**
 * Display helpers over the monthly quotas the server reports (ADR-018). The server decides whether a start is
 * allowed; these only describe the numbers. DOM-free so a mobile client can reuse them.
 */

/** The quota month follows Vietnam time (ADR-018); dates such as `resets_at` are shown in it. */
export const QUOTA_TIMEZONE = 'Asia/Ho_Chi_Minh'

/** Share of the limit at which the dashboard starts warning. */
export const NEAR_LIMIT_RATIO = 0.8

/** Places taken this month: counted attempts plus unfinished ones that still hold a place (what the start check uses). */
export const consumedOf = (q: QuotaUsage): number => q.used + q.open

export type QuotaLevel = 'ok' | 'near' | 'exhausted'

export function quotaLevel(q: QuotaUsage): QuotaLevel {
  if (q.limit === null) return 'ok'
  if (q.remaining === 0 || consumedOf(q) >= q.limit) return 'exhausted'
  return q.limit > 0 && consumedOf(q) / q.limit >= NEAR_LIMIT_RATIO ? 'near' : 'ok'
}

/** Kinds that are used up or nearly used up, worst first. */
export function quotaWarnings(plan: MyPlan): { kind: QuotaKind; level: Exclude<QuotaLevel, 'ok'> }[] {
  const out: { kind: QuotaKind; level: Exclude<QuotaLevel, 'ok'> }[] = []
  for (const kind of QUOTA_KINDS) {
    const q = plan.quotas[kind]
    if (!q) continue
    const level = quotaLevel(q)
    if (level !== 'ok') out.push({ kind, level })
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'exhausted' ? -1 : 1))
}

/** The plan to suggest next, null for the top tier. */
export const nextTier = (tier: PlanTier): Exclude<PlanTier, 'FREE'> | null =>
  tier === 'FREE' ? 'PLUS' : tier === 'PLUS' ? 'PREMIUM' : null
