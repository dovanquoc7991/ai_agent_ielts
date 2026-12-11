import { useState, type ReactNode } from 'react'
import { Check, ClipboardCheck, Infinity as InfinityIcon, ListChecks, Target } from 'lucide-react'
import { QUOTA_KINDS, type QuotaKind } from '../../api'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n'
import { useMyPlan } from '../plan/usePlan'
import { currencyFromBrowser, formatPlanPrice, PLAN_KEYS, PLAN_QUOTAS, planCopyKeys, planKeyOf, PRICES } from './plans'
import '../../pages/pricing.css'

type BillingPeriod = 'monthly' | 'yearly'

const QUOTA_ICONS: Record<QuotaKind, ReactNode> = {
  FULL_MOCK: <ClipboardCheck size={18} aria-hidden="true" />,
  SKILL_TEST: <Target size={18} aria-hidden="true" />,
  PART_TEST: <ListChecks size={18} aria-hidden="true" />,
}

export function PricingPlans() {
  const { t } = useT()
  const currency = currencyFromBrowser()
  const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>('monthly')
  // Signed in: mark the learner's plan (guests have none, the query stays idle).
  const plan = useMyPlan().data
  const currentKey = plan ? planKeyOf(plan.tier) : null

  return (
    <>
      <div className="pricing__controls">
        <div className="pricing__billing" role="group" aria-label={t('pricing.billingLabel')}>
          <button type="button" aria-pressed={billingPeriod === 'monthly'} onClick={() => setBillingPeriod('monthly')}>
            {t('pricing.monthly')}
          </button>
          <button type="button" aria-pressed={billingPeriod === 'yearly'} onClick={() => setBillingPeriod('yearly')}>
            {t('pricing.yearly')}
            <span className="pricing__saving">{t('pricing.saveTwoMonths')}</span>
          </button>
        </div>
      </div>

      <section className="pricing__plans" aria-label={t('pricing.plansLabel')}>
        {PLAN_KEYS.map((planKey) => {
          const featured = planKey === 'plus'
          const price = PRICES[planKey][currency][billingPeriod]
          const isFree = planKey === 'free'
          const isCurrent = planKey === currentKey

          return (
            <article
              key={planKey}
              className={`pricing-card pricing-card--${planKey}${featured ? ' pricing-card--featured' : ''}${isCurrent ? ' pricing-card--current' : ''}`}
              aria-labelledby={`pricing-${planKey}-title`}
            >
              {isCurrent ? (
                <span className="pricing-card__badge pricing-card__badge--current">
                  <Check size={14} aria-hidden="true" />
                  {t('plan.currentPlan')}
                </span>
              ) : (
                featured && <span className="pricing-card__badge">{t('pricing.mostPopular')}</span>
              )}
              <header className="pricing-card__head">
                <div>
                  <h2 id={`pricing-${planKey}-title`}>{t(planCopyKeys[planKey].name)}</h2>
                  <p>{t(planCopyKeys[planKey].description)}</p>
                </div>
              </header>
              <div className="pricing-card__price">
                {/* Keyed by period so the price re-animates when the billing toggle changes. */}
                <strong key={billingPeriod}>{formatPlanPrice(price, currency)}</strong>
                <span>
                  {isFree
                    ? t('pricing.freeForever')
                    : billingPeriod === 'monthly'
                      ? t('pricing.perMonth')
                      : t('pricing.perYear')}
                </span>
              </div>
              <p className="pricing-card__billing-note">
                {isFree ? null : billingPeriod === 'yearly' ? (
                  <>
                    <span className="pricing-card__saving">{t('pricing.yearlySaving')}</span>
                    {t('pricing.billedYearly')}
                  </>
                ) : null}
              </p>
              <ul className="pricing-card__features">
                {QUOTA_KINDS.map((kind) => {
                  const limit = PLAN_QUOTAS[planKey][kind]
                  return (
                    <li key={kind}>
                      {limit === null ? <InfinityIcon size={18} aria-hidden="true" /> : QUOTA_ICONS[kind]}
                      <span>{limit === null ? t(`plan.unlimited.${kind}`) : t(`plan.perMonth.${kind}`, { count: limit })}</span>
                    </li>
                  )
                })}
                {!isFree && (
                  <li>
                    <InfinityIcon size={18} aria-hidden="true" />
                    <span>{t('pricing.features.plusVocabularyUpgrade')}</span>
                  </li>
                )}
              </ul>
              {isCurrent ? (
                <Button type="button" disabled fullWidth className="pricing-card__action">
                  {t('plan.currentPlan')}
                </Button>
              ) : isFree ? (
                <Button to="/register" variant="secondary" fullWidth className="pricing-card__action">
                  {t('pricing.startFree')}
                </Button>
              ) : (
                // No payment method exists yet: a fully styled button that deliberately does nothing.
                <Button type="button" size="lg" fullWidth className="pricing-card__action pricing-card__action--trial">
                  {t('pricing.trialButton')}
                </Button>
              )}
            </article>
          )
        })}
      </section>
    </>
  )
}
