import { Link } from 'react-router'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { PageTransition } from '../components/motion/PageTransition'
import { useT } from '../i18n'
import { Seo, breadcrumbLd, webPageLd } from '../seo'
import './billing-info.css'
import './pages.css'

const METHODS = [
  { id: 'momo' },
  { id: 'cards' },
] as const

export default function PaymentMethodsPage() {
  const { t } = useT()

  return (
    <PageTransition>
      <Seo
        title={t('paymentMethods.title')}
        description={t('paymentMethods.lead')}
        canonicalPath="/payment-methods"
        jsonLd={[
          webPageLd('WebPage', t('paymentMethods.title'), '/payment-methods'),
          breadcrumbLd([
            { name: t('nav.home'), path: '/' },
            { name: t('paymentMethods.title'), path: '/payment-methods' },
          ]),
        ]}
      />
      <div className="page billing-info">
        <header className="billing-info__head">
          <p className="billing-info__eyebrow">{t('paymentMethods.eyebrow')}</p>
          <h1>{t('paymentMethods.title')}</h1>
          <p className="billing-info__lead">{t('paymentMethods.lead')}</p>
        </header>

        <section className="billing-info__notice" role="status" aria-live="polite">
          <span className="billing-info__notice-mark" aria-hidden="true">!</span>
          <div>
            <h2>{t('paymentMethods.availabilityTitle')}</h2>
            <p>{t('paymentMethods.availabilityText')}</p>
          </div>
        </section>

        <section className="billing-info__section" aria-labelledby="payment-options-heading">
          <div className="billing-info__section-head">
            <h2 id="payment-options-heading">{t('paymentMethods.optionsTitle')}</h2>
            <p>{t('paymentMethods.optionsLead')}</p>
          </div>
          <div className="billing-info__grid">
            {METHODS.map(({ id }) => (
              <Card as="article" key={id} className="billing-info__method">
                <span
                  className={`billing-info__icon${id === 'cards' ? ' billing-info__icon--cards' : ''}`}
                  aria-hidden="true"
                >
                  {id === 'momo' ? (
                    <img className="billing-info__momo-logo" src="/brand/momo-logo.png" alt="" />
                  ) : (
                    <img className="billing-info__card-logo" src="/brand/bank-card-logo.png" alt="" />
                  )}
                </span>
                <div className="billing-info__method-copy">
                  <div className="billing-info__method-title">
                    <h3>{t(`paymentMethods.methods.${id}.title`)}</h3>
                    <span className="billing-info__badge">{t('paymentMethods.planned')}</span>
                  </div>
                  <p>{t(`paymentMethods.methods.${id}.text`)}</p>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section className="billing-info__grid" aria-label={t('paymentMethods.billingDetailsTitle')}>
          <Card as="article" className="billing-info__detail">
            <h2>{t('paymentMethods.currencyTitle')}</h2>
            <p>{t('paymentMethods.currencyText')}</p>
            <ul className="billing-info__currency-list">
              <li><strong>VND</strong><span>{t('paymentMethods.vnd')}</span></li>
              <li><strong>USD</strong><span>{t('paymentMethods.usd')}</span></li>
            </ul>
          </Card>
          <Card as="article" className="billing-info__detail">
            <h2>{t('paymentMethods.renewalTitle')}</h2>
            <p>{t('paymentMethods.renewalText')}</p>
          </Card>
        </section>

        <p className="billing-info__brand-note">{t('paymentMethods.brandNote')}</p>

        <section className="billing-info__cta" aria-labelledby="payment-cta-heading">
          <h2 id="payment-cta-heading">{t('paymentMethods.ctaTitle')}</h2>
          <p>{t('paymentMethods.ctaText')}</p>
          <div className="billing-info__actions">
            <Button to="/packages">{t('paymentMethods.plansLink')}</Button>
            <Button to="/contact" variant="ghost">{t('paymentMethods.contactLink')}</Button>
          </div>
          <Link className="billing-info__policy-link" to="/refund-policy">{t('paymentMethods.refundLink')}</Link>
        </section>
      </div>
    </PageTransition>
  )
}
