import { useLocation } from 'react-router'
import { Infinity as InfinityIcon } from 'lucide-react'
import { Accordion, type AccordionItem } from '../components/ui/Accordion'
import { PageTransition } from '../components/motion/PageTransition'
import { useT } from '../i18n'
import { QUOTA_KINDS } from '../api'
import { Seo } from '../seo'
import { PricingPlans } from '../features/pricing/PricingPlans'
import { BASIC_VOCABULARY_DAILY, PLAN_KEYS, PLAN_QUOTAS, planCopyKeys, type PlanKey } from '../features/pricing/plans'
import './pricing.css'
import './pages.css'

/** One comparison cell: a bold number with its unit, or an Infinity icon (null = unlimited). data-label feeds the stacked mobile layout. */
function CompareCell({ planKey, value, unit }: { planKey: PlanKey; value: number | null; unit: string }) {
  const { t } = useT()
  return (
    <td className={planKey === 'plus' ? 'is-featured' : undefined} data-label={t(planCopyKeys[planKey].name)}>
      {value === null ? (
        <>
          <InfinityIcon size={20} strokeWidth={2.5} aria-hidden="true" className="pricing__table-infinity" />
          <span className="visually-hidden">{t('pricing.compare.unlimited')}</span>
        </>
      ) : (
        <>
          <strong>{value}</strong> <span className="pricing__table-unit">{unit}</span>
        </>
      )}
    </td>
  )
}

export default function PackagesPage() {
  const { t } = useT()
  const { search } = useLocation()
  const faqItems: AccordionItem[] = [
    {
      id: 'features',
      title: t('pricing.faq.featuresQuestion'),
      content: <p>{t('pricing.faq.featuresAnswer')}</p>,
    },
    {
      id: 'billing',
      title: t('pricing.faq.billingQuestion'),
      content: <p>{t('pricing.faq.billingAnswer')}</p>,
    },
    {
      id: 'availability',
      title: t('pricing.faq.availabilityQuestion'),
      content: <p>{t('pricing.faq.availabilityAnswer')}</p>,
    },
    {
      id: 'currency',
      title: t('pricing.faq.currencyQuestion'),
      content: <p>{t('pricing.faq.currencyAnswer')}</p>,
    },
  ]

  return (
    <PageTransition>
      <Seo
        title={t('pricing.seoTitle')}
        description={t('pricing.seoDescription')}
        canonicalPath="/packages"
        noindex={search.length > 0}
      />
      <div className="page pricing-page">
        <header className="pricing__hero">
          <h1>{t('pricing.title')}</h1>
          <p className="pricing__lead">{t('pricing.lead')}</p>
        </header>

        <PricingPlans />

        <p className="pricing__payment-note" role="note">
          {t('pricing.paymentNotice')}
        </p>
        <section className="pricing__compare" aria-labelledby="pricing-compare-title">
          <header className="pricing__section-head">
            <h2 id="pricing-compare-title">{t('pricing.compare.title')}</h2>
            <p>{t('pricing.compare.lead')}</p>
          </header>
          <div className="pricing__table-wrap">
            <table className="pricing__table">
              <caption className="visually-hidden">{t('pricing.compare.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('pricing.compare.featureColumn')}</th>
                  {PLAN_KEYS.map((planKey) => (
                    <th key={planKey} scope="col" className={planKey === 'plus' ? 'is-featured' : undefined}>
                      {t(planCopyKeys[planKey].name)}
                      {planKey === 'plus' && <span className="pricing__table-badge">{t('pricing.mostPopular')}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="pricing__group">
                  <th scope="colgroup" colSpan={4}>
                    {t('pricing.compare.groupTests')}
                  </th>
                </tr>
                {QUOTA_KINDS.map((kind) => (
                  <tr key={kind}>
                    <th scope="row">{t(`plan.kinds.${kind}`)}</th>
                    {PLAN_KEYS.map((planKey) => (
                      <CompareCell key={planKey} planKey={planKey} value={PLAN_QUOTAS[planKey][kind]} unit={t('pricing.compare.unitMonth')} />
                    ))}
                  </tr>
                ))}
                <tr className="pricing__group">
                  <th scope="colgroup" colSpan={4}>
                    {t('pricing.compare.groupVocabulary')}
                  </th>
                </tr>
                <tr>
                  <th scope="row">{t('pricing.compare.vocabularyFeature')}</th>
                  {PLAN_KEYS.map((planKey) => (
                    <CompareCell
                      key={planKey}
                      planKey={planKey}
                      value={planKey === 'free' ? BASIC_VOCABULARY_DAILY : null}
                      unit={t('pricing.compare.unitDay')}
                    />
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="pricing__notice" role="note">
            {t('pricing.compare.monthNote')}
          </p>
        </section>
        <section className="pricing__faq" aria-labelledby="pricing-faq-title">
          <header className="pricing__section-head">
            <h2 id="pricing-faq-title">{t('pricing.faq.title')}</h2>
            <p>{t('pricing.faq.lead')}</p>
          </header>
          <Accordion items={faqItems} headingLevel={3} />
        </section>
      </div>
    </PageTransition>
  )
}
