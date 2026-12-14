import { Infinity as InfinityIcon } from 'lucide-react'
import type { MyPlan, QuotaKind } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { consumedOf } from './quota'
import './usage.css'

export function QuotaDonut({ plan, kind, size = 84, showRemaining = false }: {
  plan: MyPlan
  kind: QuotaKind
  size?: number
  showRemaining?: boolean
}) {
  const { t } = useT()
  const quota = plan.quotas[kind]
  const consumed = consumedOf(quota)
  const progress = quota.limit === null ? 1 : quota.limit > 0 ? Math.min(1, consumed / quota.limit) : 0
  const limitLabel = quota.limit === null ? t('planUsage.unlimited') : String(quota.limit)
  const kindLabel = t(`plan.kinds.${kind}`)
  const summary = t('planUsage.chartSummary', {
    kind: kindLabel,
    used: quota.used,
    open: quota.open,
    limit: limitLabel,
  })

  return (
    <figure className="plan-quota">
      <div className="plan-quota__chart" style={{ width: size, height: size }} role="img" aria-label={summary}>
        <svg viewBox="0 0 44 44" aria-hidden="true">
          <circle className="plan-quota__track" cx="22" cy="22" r="17" />
          <circle
            className="plan-quota__value"
            cx="22"
            cy="22"
            r="17"
            style={{ strokeDasharray: `${2 * Math.PI * 17 * progress} ${2 * Math.PI * 17}` }}
          />
        </svg>
        <span className="plan-quota__center" aria-hidden="true">
          {quota.limit === null ? (
            <InfinityIcon className="plan-quota__infinity" size={28} aria-hidden="true" />
          ) : (
            <>
              <strong>{consumed}</strong>
              <span>/{quota.limit}</span>
            </>
          )}
        </span>
      </div>
      <figcaption className="plan-quota__kind">{kindLabel}</figcaption>
      {showRemaining && (
        <span className="plan-quota__remaining">
          {quota.limit === null
            ? t('planUsage.unlimited')
            : t('planUsage.remaining', { count: quota.remaining ?? 0 })}
        </span>
      )}
      {quota.open > 0 && (
        <span className="plan-quota__open">{t('planUsage.inProgress', { count: quota.open })}</span>
      )}
    </figure>
  )
}
