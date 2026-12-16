import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { PageTransition } from '../components/motion/PageTransition'
import { useT } from '../i18n'
import { Seo, breadcrumbLd, webPageLd } from '../seo'
import './billing-info.css'
import './pages.css'

const SECTIONS = ['what', 'necessary', 'settings', 'security', 'analytics', 'choice', 'manage', 'changes'] as const

/** Change `cookiePolicy.updated` with the text, and raise COOKIE_NOTICE_VERSION when visitors must be asked again. */
export default function CookiePolicyPage() {
  const { t } = useT()

  return (
    <PageTransition>
      <Seo
        title={t('cookiePolicy.title')}
        description={t('cookiePolicy.lead')}
        canonicalPath="/cookie-policy"
        jsonLd={[
          webPageLd('WebPage', t('cookiePolicy.title'), '/cookie-policy'),
          breadcrumbLd([
            { name: t('nav.home'), path: '/' },
            { name: t('cookiePolicy.title'), path: '/cookie-policy' },
          ]),
        ]}
      />
      <div className="page billing-info">
        <header className="billing-info__head">
          <p className="billing-info__eyebrow">{t('cookiePolicy.eyebrow')}</p>
          <h1>{t('cookiePolicy.title')}</h1>
          <p className="billing-info__lead">{t('cookiePolicy.lead')}</p>
          <p>{t('cookiePolicy.updated')}</p>
        </header>

        {SECTIONS.map((section) => (
          <Card as="section" className="billing-info__detail" key={section}>
            <h2>{t(`cookiePolicy.${section}Title`)}</h2>
            <p>{t(`cookiePolicy.${section}Text`)}</p>
          </Card>
        ))}

        <section className="billing-info__cta" aria-labelledby="cookie-contact-heading">
          <h2 id="cookie-contact-heading">{t('cookiePolicy.contactTitle')}</h2>
          <p>{t('cookiePolicy.contactText')}</p>
          <div className="billing-info__actions">
            <Button to="/contact">{t('cookiePolicy.contactLink')}</Button>
          </div>
        </section>
      </div>
    </PageTransition>
  )
}
