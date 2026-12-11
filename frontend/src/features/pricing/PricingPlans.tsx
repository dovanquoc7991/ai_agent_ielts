import { useState } from 'react'
import { Check } from 'lucide-react'
import { QUOTA_KINDS } from '../../api'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n'
import { useMyPlan } from '../plan/usePlan'
import { currencyFromBrowser, formatPlanPrice, PLAN_KEYS, PLAN_QUOTAS, planCopyKeys, planKeyOf, PRICES } from './plans'
import '../../pages/pricing.css'

type BillingPeriod = 'monthly' | 'yearly'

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
              className={`pricing-card${featured ? ' pricing-card--featured' : ''}`}
              aria-labelledby={`pricing-${planKey}-title`}
            >
              {/* Only the learner's current plan is flagged; the purple "Most popular" pill was removed. */}
              {isCurrent && <span className="pricing-card__badge pricing-card__badge--current">{t('plan.currentPlan')}</span>}
              <header className="pricing-card__head">
                <h2 id={`pricing-${planKey}-title`}>{t(planCopyKeys[planKey].name)}</h2>
                <p>{t(planCopyKeys[planKey].description)}</p>
              </header>
              <div className="pricing-card__price">
                <strong>{formatPlanPrice(price, currency)}</strong>
                <span>
                  {isFree
                    ? t('pricing.freeForever')
                    : billingPeriod === 'monthly'
                      ? t('pricing.perMonth')
                      : t('pricing.perYear')}
                </span>
              </div>
              {!isFree && billingPeriod === 'yearly' && (
                <p className="pricing-card__billing-note">{t('pricing.billedYearly')}</p>
              )}
              <ul className="pricing-card__features">
                {planKey === 'plus' && (
                  <li className="pricing-card__feature--upgrade">
                    <Check size={18} aria-hidden="true" />
                    <span>{t('pricing.features.includesBasic')}</span>
                  </li>
                )}
                {planKey === 'premium' && (
                  <li className="pricing-card__feature--upgrade">
                    <Check size={18} aria-hidden="true" />
                    <span>{t('pricing.features.includesPlus')}</span>
                  </li>
                )}
                {QUOTA_KINDS.map((kind) => {
                  const limit = PLAN_QUOTAS[planKey][kind]
                  return (
                    <li key={kind}>
                      <Check size={18} aria-hidden="true" />
                      <span>{limit === null ? t(`plan.unlimited.${kind}`) : t(`plan.perMonth.${kind}`, { count: limit })}</span>
                    </li>
                  )
                })}
                {planKey === 'plus' && (
                  <li className="pricing-card__feature--upgrade">
                    <Check size={18} aria-hidden="true" />
                    <span>{t('pricing.features.plusVocabularyUpgrade')}</span>
                  </li>
                )}
                {planKey === 'premium' && (
                  <li className="pricing-card__feature--upgrade">
                    <Check size={18} aria-hidden="true" />
                    <span>{t('pricing.features.premiumExamUpgrade')}</span>
                  </li>
                )}
                {planKey === 'premium' && (
                  <li className="pricing-card__feature--upgrade">
                    <Check size={18} aria-hidden="true" />
                    <span>{t('pricing.features.premiumVocabularyUpgrade')}</span>
                  </li>
                )}
              </ul>
              {!isFree && (
                <div className="pricing-card__trial">
                  <strong>{t('pricing.trialIncluded')}</strong>
                  <span>{t('pricing.trialRule')}</span>
                  <span>{t('pricing.cancellationNotice')}</span>
                </div>
              )}
              {isCurrent ? (
                <Button type="button" disabled fullWidth className="pricing-card__action">
                  {t('plan.currentPlan')}
                </Button>
              ) : isFree ? (
                <Button to="/register" fullWidth className="pricing-card__action">
                  {t('pricing.startFree')}
                </Button>
              ) : (
                <Button type="button" disabled fullWidth className="pricing-card__action">
                  {t('pricing.comingSoon')}
                </Button>
              )}
            </article>
          )
        })}
      </section>
    </>
  )
}
