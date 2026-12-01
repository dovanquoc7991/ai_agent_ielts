import { useState } from 'react'
import { Check } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n'
import type { MessageKey } from '../../i18n/types'
import { PLAN_KEYS, planCopyKeys, PRICES, type PlanKey } from './plans'
import '../../pages/pricing.css'

type Currency = 'VND' | 'USD'
type BillingPeriod = 'monthly' | 'yearly'

function currencyFromBrowser(): Currency {
  const preferredLanguage = navigator.languages?.[0] ?? navigator.language
  return /^vi(?:-|$)/i.test(preferredLanguage) || /-VN(?:-|$)/i.test(preferredLanguage) ? 'VND' : 'USD'
}

function formatPrice(amount: number, currency: Currency): string {
  return new Intl.NumberFormat(currency === 'VND' ? 'vi-VN' : 'en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'VND' ? 0 : 2,
  }).format(amount)
}

const planFeatures: Record<PlanKey, MessageKey[]> = {
  free: ['pricing.plans.free.featureOne', 'pricing.plans.free.featureTwo', 'pricing.plans.free.featureThree'],
  plus: ['pricing.plans.plus.featureOne', 'pricing.plans.plus.featureTwo', 'pricing.plans.plus.featureThree'],
  premium: [
    'pricing.plans.premium.featureOne',
    'pricing.plans.premium.featureTwo',
    'pricing.plans.premium.featureThree',
  ],
}

export function PricingPlans({ context = 'public' }: { context?: 'public' | 'account' }) {
  const { t } = useT()
  const currency = currencyFromBrowser()
  const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>('monthly')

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

          return (
            <article
              key={planKey}
              className={`pricing-card${featured ? ' pricing-card--featured' : ''}`}
              aria-labelledby={`pricing-${planKey}-title`}
            >
              {featured && <span className="pricing-card__badge">{t('pricing.popular')}</span>}
              <header className="pricing-card__head">
                <h2 id={`pricing-${planKey}-title`}>{t(planCopyKeys[planKey].name)}</h2>
                <p>{t(planCopyKeys[planKey].description)}</p>
              </header>
              <div className="pricing-card__price">
                <strong>{formatPrice(price, currency)}</strong>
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
                {planFeatures[planKey].map((featureKey) => (
                  <li key={featureKey}>
                    <Check size={18} aria-hidden="true" />
                    <span>{t(featureKey)}</span>
                  </li>
                ))}
              </ul>
              {context === 'account' ? (
                <Button type="button" disabled fullWidth className="pricing-card__action">
                  {isFree ? t('pricing.selectFree') : t('pricing.upgrade')}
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
