import { Check, Minus } from 'lucide-react'
import { PageTransition } from '../components/motion/PageTransition'
import { Reveal } from '../components/motion/Reveal'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { SHOW_AFFILIATION_NOTE } from '../features/constants'
import { useSiteInfo } from '../layouts/siteInfo'
import { Seo, breadcrumbLd, webPageLd } from '../seo'
import './pages.css'

const VALUES = [
  { title: 'Clarity', text: 'Plain descriptions, visible prices, and no hidden terms.' },
  {
    title: 'Fairness',
    text: 'The price you see is the price you pay for the package shown, with any discount clearly marked.',
  },
  {
    title: 'Respect for your time',
    text: 'Quantity, monthly, yearly and hybrid packages, so you can choose how you want to practice.',
  },
]

const YES = [
  'Access to IELTS-style mock tests and practice, sold as packages.',
  'Packages by number of tests, by time (monthly or yearly), or both.',
  'An account to keep your purchases and active packages together.',
]

const NO = ['Courses, classes or lessons.', 'Tutoring or teacher feedback.', 'Booking for the official IELTS exam.']

function RulerArt() {
  return (
    <svg className="about__art" viewBox="0 0 240 160" aria-hidden="true" focusable="false">
      <rect x="8" y="24" width="224" height="112" rx="16" />
      {Array.from({ length: 19 }, (_, i) => (
        <line key={i} x1={24 + i * 11.5} x2={24 + i * 11.5} y1="24" y2={i % 2 === 0 ? 56 : 44} />
      ))}
      <path d="M24 100h192" />
      <path d="M120 88l8 8-8 8-8-8z" />
    </svg>
  )
}

export default function AboutPage() {
  const { siteName } = useSiteInfo()
  return (
    <PageTransition>
      <Seo
        title="About"
        description={`Learn what ${siteName} offers: access to IELTS-style mock tests and practice in packages.`}
        jsonLd={[
          webPageLd('AboutPage', `About ${siteName}`, '/about'),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: 'About', path: '/about' },
          ]),
        ]}
      />
      <div className="page about">
        <header className="about__head">
          <h1>About {siteName}</h1>
          <p className="about__lead">
            {siteName} sells access to IELTS-style mock tests and practice, in packages you can compare and choose from.
          </p>
        </header>

        <section className="about__mission" aria-labelledby="mission-heading">
          <div>
            <h2 id="mission-heading">Our mission</h2>
            <p>
              To make IELTS mock test and practice access simple to find, compare and buy. We want you to know exactly
              what a package includes and what it costs before you pay.
            </p>
          </div>
          <RulerArt />
        </section>

        <section aria-labelledby="values-heading">
          <h2 id="values-heading">What we value</h2>
          <ul className="about__values">
            {VALUES.map((v, i) => (
              <Reveal as="li" key={v.title} index={i}>
                <Card className="about__card">
                  <h3>{v.title}</h3>
                  <p>{v.text}</p>
                </Card>
              </Reveal>
            ))}
          </ul>
        </section>

        <section aria-labelledby="scope-heading">
          <h2 id="scope-heading">What we provide</h2>
          <div className="about__scope">
            <Reveal>
              <Card className="about__card">
                <h3>What you can get</h3>
                <ul className="about__list">
                  {YES.map((t) => (
                    <li key={t}>
                      <Check size={18} aria-hidden="true" className="about__icon about__icon--yes" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </Reveal>
            <Reveal index={1}>
              <Card className="about__card">
                <h3>What we do not offer</h3>
                <ul className="about__list">
                  {NO.map((t) => (
                    <li key={t}>
                      <Minus size={18} aria-hidden="true" className="about__icon" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </Reveal>
          </div>
        </section>

        {SHOW_AFFILIATION_NOTE && (
          <p className="about__note">
            {siteName} is an independent provider and is not affiliated with the owners of the IELTS exam.
          </p>
        )}

        <section className="about__cta" aria-labelledby="about-cta-heading">
          <h2 id="about-cta-heading">Ready to look at the packages?</h2>
          <div className="about__cta-actions">
            <Button to="/packages">Explore packages</Button>
            <Button variant="ghost" to="/contact">
              Contact us
            </Button>
          </div>
        </section>
      </div>
    </PageTransition>
  )
}
