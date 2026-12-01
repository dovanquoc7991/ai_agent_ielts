import { ArrowRight, BookOpen, Clock, ListChecks } from 'lucide-react'
import { Link } from 'react-router'
import { Section } from '../../components/layout/Section'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { ALL_SKILLS, LATEST_TESTS, type LatestTestConfig } from './latestTestsConfig'
import './latest-tests.css'

/** Hidden "Coming soon" text that describes the test-library button (aria-describedby). */
const SOON_ID = 'lt-coming-soon'
/** Exam name on the decorative covers; a proper name, not translated. */
const BRAND = 'IELTS'

function LatestTestCard({ test }: { test: LatestTestConfig }) {
  const { t } = useT()
  const skills =
    test.skills.length === ALL_SKILLS.length
      ? t('home.latestTests.meta.allSkills')
      : test.skills.map((s) => t(`home.art.${s}` as const)).join(', ')
  return (
    <Link to="/packages" className={`lt-card lt-card--${test.tone}`}>
      {/* Decorative cover drawn in tokens: the title below carries the meaning. */}
      <div className="lt-card__art" aria-hidden="true">
        <svg className="lt-card__shapes" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" focusable="false">
          <circle className="lt-card__orb" cx="268" cy="30" r="64" />
          <rect className="lt-card__tile" x="190" y="96" width="96" height="96" rx="18" transform="rotate(18 238 144)" />
        </svg>
        <span className="lt-card__period">{t(`home.latestTests.items.${test.id}.period` as const)}</span>
        <span className="lt-card__brand">{BRAND}</span>
        <span className="lt-card__kind">{t('home.latestTests.coverLabel')}</span>
      </div>
      <div className="lt-card__body">
        <h3 className="lt-card__title">{t(`home.latestTests.items.${test.id}.title` as const)}</h3>
        <p className="lt-card__meta">
          <span>
            <BookOpen size={16} aria-hidden="true" />
            {skills}
          </span>
          <span>
            <ListChecks size={16} aria-hidden="true" />
            {t('home.latestTests.meta.questions', { n: test.questions })}
          </span>
          <span>
            <Clock size={16} aria-hidden="true" />
            {t('home.latestTests.meta.minutes', { n: test.minutes })}
          </span>
        </p>
      </div>
    </Link>
  )
}

export function LatestTests() {
  const { t } = useT()
  return (
    <Section id="latest-tests" tone="subtle" labelledBy="latest-tests-heading" className="lt">
      <div className="lt__head">
        {/* Split into before / highlight / after so each language keeps its own word order. */}
        <h2 id="latest-tests-heading" tabIndex={-1} className="section__title lt__title">
          {t('home.latestTests.titleBefore')}
          <span className="section__hl">{t('home.latestTests.titleHighlight')}</span>
          {t('home.latestTests.titleAfter')}
        </h2>
        <p className="section__tagline">{t('home.latestTests.sub')}</p>
      </div>
      <ul className="lt__grid">
        {LATEST_TESTS.map((test) => (
          <li key={test.id}>
            <LatestTestCard test={test} />
          </li>
        ))}
      </ul>
      <div className="lt__more">
        {/* Not available yet: focusable and announced, but it does nothing (no onClick). */}
        <Button
          size="lg"
          className="lt__cta"
          rightIcon={<ArrowRight size={20} />}
          aria-disabled="true" aria-describedby={SOON_ID}>
          {t('home.latestTests.cta')}
        </Button>
        <span aria-hidden="true">
          <Badge tone="accent" size="md">
            {t('home.latestTests.comingSoon')}
          </Badge>
        </span>
        <span id={SOON_ID} hidden>
          {t('home.latestTests.comingSoon')}
        </span>
      </div>
    </Section>
  )
}
