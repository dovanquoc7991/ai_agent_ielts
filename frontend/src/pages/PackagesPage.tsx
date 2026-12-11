import { useLocation } from 'react-router'
import { Accordion, type AccordionItem } from '../components/ui/Accordion'
import { PageTransition } from '../components/motion/PageTransition'
import { useT } from '../i18n'
import { QUOTA_KINDS } from '../api'
import { Seo } from '../seo'
import { PricingPlans } from '../features/pricing/PricingPlans'
import { PLAN_KEYS, PLAN_QUOTAS, planCopyKeys } from '../features/pricing/plans'
import './pricing.css'
import './pages.css'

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
          <div className="pricing__table-wrap" tabIndex={0} role="region" aria-label={t('pricing.compare.title')}>
            <table className="pricing__table">
              <caption className="visually-hidden">{t('pricing.compare.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('pricing.compare.featureColumn')}</th>
                  {PLAN_KEYS.map((planKey) => (
                    <th key={planKey} scope="col">
                      {t(planCopyKeys[planKey].name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {QUOTA_KINDS.map((kind) => (
                  <tr key={kind}>
                    <th scope="row">{t(`plan.kinds.${kind}`)}</th>
                    {PLAN_KEYS.map((planKey) => {
                      const limit = PLAN_QUOTAS[planKey][kind]
                      return <td key={planKey}>{limit === null ? t('pricing.compare.unlimited') : t('pricing.compare.perMonth', { count: limit })}</td>
                    })}
                  </tr>
                ))}
                <tr>
                  <th scope="row">{t('pricing.compare.vocabularyFeature')}</th>
                  <td>{t('pricing.compare.basicVocabulary')}</td>
                  <td>{t('pricing.compare.vocabularyUnlimited')}</td>
                  <td>{t('pricing.compare.vocabularyUnlimited')}</td>
                </tr>
                <tr>
                  <th scope="row">{t('pricing.compare.planInheritance')}</th>
                  <td>{t('pricing.compare.basicBenefits')}</td>
                  <td>{t('pricing.compare.plusBenefits')}</td>
                  <td>{t('pricing.compare.premiumBenefits')}</td>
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
