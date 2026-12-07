import { useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { PRICING_PATH } from '../pricing/plans'
import { QuotaUsageList } from './QuotaUsageList'
import { quotaWarnings } from './quota'
import { useAuth } from '../auth/authContext'
import { useMyPlan } from './usePlan'
import './plan.css'

/** Dismissal is remembered per user and quota month: the stored value is the month's `resets_at`. */
const dismissKey = (userId: number | string) => `quota-banner-dismissed.${userId}`

function readDismissed(userId: number | string | undefined): string | null {
  if (userId === undefined) return null
  try {
    return window.localStorage.getItem(dismissKey(userId))
  } catch {
    return null
  }
}

/**
 * Customer dashboard notice when a monthly quota is used up or at least 80% used, linking to the plans. Dismissed
 * for the rest of the quota month; it comes back after the reset. Silent while loading or when the plan is unavailable.
 */
export function QuotaBanner() {
  const { t, formatDate } = useT()
  const query = useMyPlan()
  const { user } = useAuth()
  const [dismissed, setDismissed] = useState(() => readDismissed(user?.id))
  const plan = query.data
  if (!plan || dismissed === plan.resets_at) return null
  const warnings = quotaWarnings(plan)
  if (warnings.length === 0) return null
  const exhausted = warnings.some((w) => w.level === 'exhausted')
  const dismiss = () => {
    try {
      if (user) window.localStorage.setItem(dismissKey(user.id), plan.resets_at)
    } catch {
      // Storage unavailable (private mode): hide for this page view only.
    }
    setDismissed(plan.resets_at)
  }
  return (
    <Alert
      tone={exhausted ? 'warning' : 'info'}
      role="status"
      className="quota-banner"
      title={exhausted ? t('plan.banner.exhaustedTitle') : t('plan.banner.nearTitle')}
      onDismiss={dismiss}
      action={
        <Button to={PRICING_PATH} size="sm" variant="primary">
          {t('plan.seePlans')}
        </Button>
      }
    >
      <QuotaUsageList plan={plan} kinds={warnings.map((w) => w.kind)} className="quota-banner__list" />
      <p>{t('plan.banner.text', { date: formatDate(plan.resets_at, { dateStyle: 'medium', timeZone: plan.timezone }) })}</p>
    </Alert>
  )
}
