import type { QuotaKind, QuotaRefusal } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { PRICING_PATH, planCopyKeys, planKeyOf } from '../pricing/plans'
import { QUOTA_TIMEZONE } from './quota'

/** The refusal of a start (403 quota_exceeded): what ran out, when it resets, and the way to more tests. */
export function QuotaExceededNotice({ kind, quota }: { kind: QuotaKind; quota: QuotaRefusal | null }) {
  const { t, formatDate } = useT()
  return (
    <Alert
      tone="warning"
      title={t('plan.exceeded.title')}
      action={
        <Button to={PRICING_PATH} variant="primary">
          {t('plan.exceeded.upgrade')}
        </Button>
      }
    >
      <p>
        {quota && quota.limit !== null
          ? t('plan.exceeded.text', { limit: quota.limit, kind: t(`plan.kindsLower.${kind}`), plan: t(planCopyKeys[planKeyOf(quota.tier)].name) })
          : t('plan.exceeded.textGeneric')}{' '}
        {quota && t('plan.exceeded.resets', { date: formatDate(quota.resets_at, { dateStyle: 'long', timeZone: quota.timezone ?? QUOTA_TIMEZONE }) })}
      </p>
      <p>{t('plan.exceeded.continueHint')}</p>
    </Alert>
  )
}
