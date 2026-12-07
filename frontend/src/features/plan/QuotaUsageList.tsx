import { QUOTA_KINDS, type MyPlan, type QuotaKind } from '../../api'
import { useT } from '../../i18n/i18nContext'

/** "2/5 part tests this month" per kind (with the in-progress share when there is one); ∞ when the plan has no limit. */
export function QuotaUsageList({ plan, kinds = QUOTA_KINDS, className }: { plan: MyPlan; kinds?: readonly QuotaKind[]; className?: string }) {
  const { t } = useT()
  return (
    <ul className={className}>
      {kinds.map((kind) => {
        const q = plan.quotas[kind]
        if (!q) return null
        const limit = q.limit === null ? '∞' : q.limit
        // Unfinished attempts hold a place until they count or end: say so ("2 used + 1 in progress of 5").
        return (
          <li key={kind}>
            {q.open > 0 ? t(`plan.usageOpen.${kind}`, { used: q.used, open: q.open, limit }) : t(`plan.usage.${kind}`, { used: q.used, limit })}
          </li>
        )
      })}
    </ul>
  )
}
