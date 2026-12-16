import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { PageTransition } from '../components/motion/PageTransition'
import { useT } from '../i18n'
import type { MessageKey } from '../i18n/types'
import { Seo, breadcrumbLd, webPageLd } from '../seo'
import './billing-info.css'
import './pages.css'

interface LegalPageProps {
  path: string
  title: MessageKey
  lead: MessageKey
  updated: MessageKey
  sections: { title: MessageKey; text: MessageKey }[]
}

/** A policy text: heading, one card per section and the way to contact us. */
export function LegalPage({ path, title, lead, updated, sections }: LegalPageProps) {
  const { t } = useT()

  return (
    <PageTransition>
      <Seo
        title={t(title)}
        description={t(lead)}
        canonicalPath={path}
        jsonLd={[
          webPageLd('WebPage', t(title), path),
          breadcrumbLd([
            { name: t('nav.home'), path: '/' },
            { name: t(title), path },
          ]),
        ]}
      />
      <div className="page billing-info">
        <header className="billing-info__head">
          <p className="billing-info__eyebrow">{t('legal.eyebrow')}</p>
          <h1>{t(title)}</h1>
          <p className="billing-info__lead">{t(lead)}</p>
          <p>{t(updated)}</p>
        </header>

        {sections.map((section) => (
          <Card as="section" className="billing-info__detail" key={section.title}>
            <h2>{t(section.title)}</h2>
            <p>{t(section.text)}</p>
          </Card>
        ))}

        <section className="billing-info__cta" aria-labelledby="legal-contact-heading">
          <h2 id="legal-contact-heading">{t('legal.contactTitle')}</h2>
          <p>{t('legal.contactText')}</p>
          <div className="billing-info__actions">
            <Button to="/contact">{t('legal.contactLink')}</Button>
          </div>
        </section>
      </div>
    </PageTransition>
  )
}
