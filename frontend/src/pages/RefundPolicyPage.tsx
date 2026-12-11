import { Link } from 'react-router'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { PageTransition } from '../components/motion/PageTransition'
import { useT } from '../i18n'
import { Seo, breadcrumbLd, webPageLd } from '../seo'
import './billing-info.css'
import './pages.css'

const POLICY_STEPS = ['eligibility', 'request', 'review', 'access'] as const

export default function RefundPolicyPage() {
  const { t } = useT()

  return (
    <PageTransition>
      <Seo
        title={t('refundPolicy.title')}
        description={t('refundPolicy.lead')}
        canonicalPath="/refund-policy"
        jsonLd={[
          webPageLd('WebPage', t('refundPolicy.title'), '/refund-policy'),
          breadcrumbLd([
            { name: t('nav.home'), path: '/' },
            { name: t('refundPolicy.title'), path: '/refund-policy' },
          ]),
        ]}
      />
      <div className="page billing-info">
        <header className="billing-info__head">
          <p className="billing-info__eyebrow">{t('refundPolicy.eyebrow')}</p>
          <h1>{t('refundPolicy.title')}</h1>
          <p className="billing-info__lead">{t('refundPolicy.lead')}</p>
        </header>

        <section className="billing-info__notice" role="status" aria-live="polite">
          <span className="billing-info__notice-mark" aria-hidden="true">!</span>
          <div>
            <h2>{t('refundPolicy.availabilityTitle')}</h2>
            <p>{t('refundPolicy.availabilityText')}</p>
          </div>
        </section>

        <section className="billing-info__section" aria-labelledby="refund-process-heading">
          <div className="billing-info__section-head">
            <h2 id="refund-process-heading">{t('refundPolicy.processTitle')}</h2>
            <p>{t('refundPolicy.processLead')}</p>
          </div>
          <ol className="billing-info__steps">
            {POLICY_STEPS.map((step, index) => (
              <li key={step}>
                <Card as="article" className="billing-info__step">
                  <span className="billing-info__step-number" aria-hidden="true">{index + 1}</span>
                  <div>
                    <h3>{t(`refundPolicy.steps.${step}.title`)}</h3>
                    <p>{t(`refundPolicy.steps.${step}.text`)}</p>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        </section>

        <Card as="section" className="billing-info__detail">
          <h2>{t('refundPolicy.timingTitle')}</h2>
          <p>{t('refundPolicy.timingText')}</p>
          <p>{t('refundPolicy.safetyText')}</p>
        </Card>

        <section className="billing-info__cta" aria-labelledby="refund-cta-heading">
          <h2 id="refund-cta-heading">{t('refundPolicy.ctaTitle')}</h2>
          <p>{t('refundPolicy.ctaText')}</p>
          <div className="billing-info__actions">
            <Button to="/contact">{t('refundPolicy.contactLink')}</Button>
            <Button to="/payment-methods" variant="ghost">{t('refundPolicy.methodsLink')}</Button>
          </div>
          <Link className="billing-info__policy-link" to="/packages">{t('refundPolicy.plansLink')}</Link>
        </section>
      </div>
    </PageTransition>
  )
}
