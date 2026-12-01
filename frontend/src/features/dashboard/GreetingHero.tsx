import { useState } from 'react'
import { useAuth } from '../auth/authContext'
import { Badge } from '../../components/ui/Badge'
import { useT } from '../../i18n/i18nContext'
import { firstName } from '../../layouts/UserMenu'
import { SoonButton } from './DashboardCard'
import heroStudent from '../../assets/dashboard/hero-student-640.webp'

/**
 * Decorative background echoing the illustration (yellow letters, purple chat bubble, dashed
 * flight path). Colours come from tokens in dashboard-home.css.
 */
function HeroShapes() {
  return (
    <svg className="dh-hero__shapes" viewBox="0 0 800 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <circle className="dh-shape dh-shape--halo" cx="660" cy="160" r="135" />
      <circle className="dh-shape dh-shape--sun" cx="770" cy="26" r="48" />
      <g className="dh-shape dh-shape--bubble">
        <rect x="470" y="22" width="66" height="40" rx="20" />
        <path d="M486 58l-6 16 20-12z" />
      </g>
      <circle className="dh-shape dh-shape--sun" cx="420" cy="232" r="18" />
      <path className="dh-shape dh-shape--path" d="M300 250C380 170 450 250 520 190S600 120 640 60" />
    </svg>
  )
}

export function GreetingHero() {
  const { t, formatDate } = useT()
  const { user } = useAuth()
  const name = user ? firstName(user.name) : ''
  const [today] = useState(() => new Date())

  return (
    <section className="dh-hero" aria-labelledby="dh-hero-title">
      <HeroShapes />
      <div className="dh-hero__text">
        <p className="dh-hero__date">
          {formatDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
        <h1 id="dh-hero-title" className="dh-hero__title">
          {name ? t('dashboardHome.hero.greeting', { name }) : t('dashboardHome.hero.greetingNoName')}
        </h1>
        <p className="dh-hero__lead">{t('dashboardHome.hero.prompt')}</p>
        <div className="dh-hero__cta">
          <SoonButton variant="primary" size="lg" className="dh-hero__btn">
            {t('dashboardHome.hero.cta')}
          </SoonButton>
          {/* Visible hint; the button's description already announces "Coming soon". */}
          <span aria-hidden="true">
            <Badge tone="accent" size="md">
              {t('dashboardHome.comingSoon')}
            </Badge>
          </span>
        </div>
      </div>
      <img
        className="dh-hero__art"
        src={heroStudent}
        alt=""
        aria-hidden="true"
        width={640}
        height={599}
        decoding="async"
        draggable={false}
      />
    </section>
  )
}
