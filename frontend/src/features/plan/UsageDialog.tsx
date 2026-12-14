import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { QUOTA_KINDS } from '../../api'
import { Button } from '../../components/ui/Button'
import { ErrorState } from '../../components/ui/ErrorState'
import { Modal } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { planCopyKeys, planKeyOf, PRICING_PATH } from '../pricing/plans'
import { nextTier, QUOTA_TIMEZONE } from './quota'
import { QuotaDonut } from './QuotaDonut'
import { useMyPlan } from './usePlan'
import './usage.css'

export function UsageDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, formatDate } = useT()
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const query = useMyPlan(open)
  const plan = query.data

  useEffect(() => {
    const changed = previousPath.current !== pathname
    previousPath.current = pathname
    if (open && changed) onClose()
  }, [open, onClose, pathname])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('planUsage.title')}
      titleRef={titleRef}
      initialFocusRef={titleRef}
      restoreFocus={false}
      size="lg"
      className="plan-usage-dialog"
    >
      {query.isPending ? (
        <div className="plan-usage__loading" aria-busy="true" aria-label={t('planUsage.loading')}>
          {[0, 1, 2].map((item) => <Skeleton key={item} variant="rect" height={148} />)}
        </div>
      ) : query.isError || !plan ? (
        <ErrorState variant="inline" retrying={query.isFetching} onRetry={() => void query.refetch()} />
      ) : (
        <div className="plan-usage">
          <section className="plan-usage__plan" aria-label={t('plan.currentPlan')}>
            <div className="plan-usage__plan-details">
              <span className="plan-usage__eyebrow">{t('planUsage.currentPlan')}</span>
              <strong>{t(planCopyKeys[planKeyOf(plan.tier)].name)}</strong>
              <span className="plan-usage__reset">
                {t('planUsage.resets', {
                  date: formatDate(plan.resets_at, {
                    dateStyle: 'medium',
                    timeZone: plan.timezone ?? QUOTA_TIMEZONE,
                  }),
                })}
              </span>
            </div>
            {nextTier(plan.tier) && (
              <Button to={PRICING_PATH} variant="accent" size="sm" className="plan-usage__upgrade-button">
                {t('pricing.upgrade')}
              </Button>
            )}
          </section>
          <div className="plan-usage__charts">
            {QUOTA_KINDS.map((kind) => (
              <QuotaDonut key={kind} plan={plan} kind={kind} size={124} showRemaining />
            ))}
          </div>
        </div>
      )}
    </Modal>
  )
}
