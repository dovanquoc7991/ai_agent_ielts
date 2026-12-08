import { QUOTA_KINDS, type MyPlan, type QuotaKind } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { consumedOf } from './quota'
import './plan.css'

/**
 * "2/5 part tests this month" per kind (with the in-progress share when there is one); ∞ when the plan has no limit.
 * With `bars`, a limited kind also gets a decorative usage bar under its line (the text carries the value).
 */
export function QuotaUsageList({
  plan,
  kinds = QUOTA_KINDS,
  className,
  bars = false,
}: {
  plan: MyPlan
  kinds?: readonly QuotaKind[]
  className?: string
  bars?: boolean
}) {
  const { t } = useT()
  return (
    <ul className={className}>
      {kinds.map((kind) => {
        const q = plan.quotas[kind]
        if (!q) return null
        const limit = q.limit === null ? '∞' : q.limit
        const share = q.limit ? Math.min(1, consumedOf(q) / q.limit) : 0
        // Unfinished attempts hold a place until they count or end: say so ("2 used + 1 in progress of 5").
        return (
          <li key={kind}>
            {q.open > 0 ? t(`plan.usageOpen.${kind}`, { used: q.used, open: q.open, limit }) : t(`plan.usage.${kind}`, { used: q.used, limit })}
            {bars && q.limit !== null && (
              <span className="quota-usage__bar" aria-hidden="true">
                <span style={{ width: `${share * 100}%` }} />
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
