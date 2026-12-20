/** Start refusals of an exam attempt, shared by the exam summary page (the only place a start is made). */
import { isApiError, type MyPlan, type QuotaKind, type QuotaRefusal } from '../../api'
import type { MessageKey } from '../../i18n/types'

export type StartProblem = 'quota' | 'bundle' | 'notOpen' | 'closed' | 'mode' | 'practiceLimit' | 'rate' | 'network' | 'other'

/** Message of every refusal except the monthly limit, which has its own notice. */
export const START_PROBLEM_KEY: Record<Exclude<StartProblem, 'quota'>, MessageKey> = {
  bundle: 'bundles.exam.startRefused',
  notOpen: 'exam.detail.errors.notOpen',
  closed: 'exam.detail.errors.closed',
  mode: 'exam.detail.errors.mode',
  practiceLimit: 'exam.detail.errors.practiceLimit',
  rate: 'exam.detail.errors.rate',
  network: 'exam.detail.errors.network',
  other: 'exam.detail.errors.other',
}

/** Branches on the machine-readable reason of a refused start, never on the message. */
export function startProblemOf(err: unknown): StartProblem {
  if (!isApiError(err)) return 'other'
  if (err.status === 403 && err.reason === 'quota_exceeded') return 'quota'
  if (err.status === 403 && err.reason === 'bundle_required') return 'bundle'
  // A scheduled exam that has not opened yet, or has closed (ADR-019).
  if (err.status === 403 && err.reason === 'exam_not_open') return 'notOpen'
  if (err.status === 403 && err.reason === 'exam_closed') return 'closed'
  if (err.status === 409 && err.reason === 'mode_not_allowed') return 'mode'
  if (err.status === 429) return err.reason === 'practice_start_limit' ? 'practiceLimit' : 'rate'
  if (err.status === 0) return 'network'
  return 'other'
}

/** Refusal details as the plan reports them, when the catalog already says the quota is used up. */
export function quotaFromPlan(plan: MyPlan | undefined, kind: QuotaKind): QuotaRefusal | null {
  const q = plan?.quotas[kind]
  return plan && q ? { ...q, tier: plan.tier, resets_at: plan.resets_at, timezone: plan.timezone } : null
}
