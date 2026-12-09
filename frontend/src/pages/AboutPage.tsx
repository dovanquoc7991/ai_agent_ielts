import { PageTransition } from '../components/motion/PageTransition'
import { Reveal } from '../components/motion/Reveal'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { SHOW_AFFILIATION_NOTE } from '../features/constants'
import { useT } from '../i18n'
import { useSiteInfo } from '../layouts/siteInfo'
import { Seo, breadcrumbLd, webPageLd } from '../seo'
import './pages.css'

const VALUE_KEYS = ['accessibility', 'continuousImprovement', 'qualityReliability', 'learnerCentered'] as const
const PROVIDE_KEYS = ['practiceTests', 'realisticExperience', 'progressTracking', 'flexibleLearning', 'learningResources'] as const

export default function AboutPage() {
  const { siteName } = useSiteInfo()
  const { t } = useT()

  return (
    <PageTransition>
      <Seo
        title={t('about.title')}
        description={t('about.intro1')}
        jsonLd={[
          webPageLd('AboutPage', t('about.title'), '/about'),
          breadcrumbLd([
            { name: t('nav.home'), path: '/' },
            { name: t('about.title'), path: '/about' },
          ]),
        ]}
      />
      <div className="page about">
        <header className="about__head">
          <h1>{t('about.title')}</h1>
          <p className="about__tagline">{t('about.tagline')}</p>
          <p className="about__lead">{t('about.intro1')}</p>
          <p className="about__intro">{t('about.intro2')}</p>
        </header>

        <section className="about__mission" aria-labelledby="mission-heading">
          <h2 id="mission-heading">{t('about.mission.title')}</h2>
          <p>{t('about.mission.paragraph1')}</p>
          <p>{t('about.mission.paragraph2')}</p>
          <p>{t('about.mission.paragraph3')}</p>
        </section>

        <section aria-labelledby="values-heading">
          <h2 id="values-heading">{t('about.valuesTitle')}</h2>
          <ul className="about__values">
            {VALUE_KEYS.map((key, index) => (
              <Reveal as="li" key={key} index={index}>
                <Card className="about__card">
                  <h3>{t(`about.values.${key}.title`)}</h3>
                  <p>{t(`about.values.${key}.text`)}</p>
                </Card>
              </Reveal>
            ))}
          </ul>
        </section>

        <section aria-labelledby="provide-heading">
          <h2 id="provide-heading">{t('about.provideTitle')}</h2>
          <div className="about__scope">
            {PROVIDE_KEYS.map((key, index) => (
              <Reveal key={key} index={index}>
                <Card className="about__card">
                  <h3>{t(`about.provides.${key}.title`)}</h3>
                  <p>{t(`about.provides.${key}.text`)}</p>
                </Card>
              </Reveal>
            ))}
          </div>
        </section>

        {SHOW_AFFILIATION_NOTE && (
          <p className="about__note">{t('about.affiliationNote', { siteName })}</p>
        )}

        <section className="about__cta" aria-labelledby="about-cta-heading">
          <h2 id="about-cta-heading">{t('about.cta.title')}</h2>
          <p>{t('about.cta.text')}</p>
          <div className="about__cta-actions">
            <Button to="/packages">{t('about.cta.getStarted')}</Button>
            <Button variant="ghost" to="/contact">
              {t('about.cta.contact')}
            </Button>
          </div>
        </section>
      </div>
    </PageTransition>
  )
}
