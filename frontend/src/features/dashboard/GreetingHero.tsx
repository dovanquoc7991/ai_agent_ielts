import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { greetingName } from '../../api'
import { useAuth } from '../auth/authContext'
import { Button } from '../../components/ui/Button'
import { ErrorState } from '../../components/ui/ErrorState'
import { useT } from '../../i18n/i18nContext'
import { useAttemptHistory } from '../exam-player/hooks'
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
  const name = user ? greetingName(user) : ''
  const [today] = useState(() => new Date())
  const attempts = useAttemptHistory({ status: 'IN_PROGRESS', per_page: 1 })
  const attempt = attempts.data?.data[0]
  const loadError = attempts.isError && !attempts.data

  return (
    <section className="dh-hero" aria-labelledby="dh-hero-title">
      <HeroShapes />
      <div className="dh-hero__text">
        <p className="dh-hero__date">
          {formatDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
        <h1 id="dh-hero-title" className="dh-hero__title">
          {name ? (
            <>
              {t('dashboardHome.hero.greetingPrefix')}{' '}
              <span className="dh-hero__name">{name}</span>
            </>
          ) : (
            t('dashboardHome.hero.greetingNoName')
          )}
        </h1>
        <p className="dh-hero__lead">
          {attempt
            ? t('dashboardHome.hero.continuePrompt', { name: attempt.exam.title })
            : t(attempts.isSuccess ? 'dashboardHome.hero.browsePrompt' : 'dashboardHome.hero.prompt')}
        </p>
        <div className="dh-hero__cta" aria-busy={attempts.isPending}>
          {attempts.isPending ? (
            <span className="visually-hidden" role="status">{t('common.loading')}</span>
          ) : loadError ? (
            <ErrorState
              variant="inline"
              title={t('dashboardHome.hero.loadError')}
              message={t('dashboardHome.hero.loadErrorText')}
              retryLabel={t('dashboardHome.hero.retry')}
              onRetry={() => {
                void attempts.refetch()
              }}
            />
          ) : (
            <Button
              to={attempt ? `/exam/attempts/${encodeURIComponent(attempt.id)}` : '/dashboard/library'}
              variant="primary"
              size="lg"
              className="dh-hero__btn"
              rightIcon={<ArrowRight size={20} />}
            >
              {t(attempt ? 'dashboardHome.hero.continueCta' : 'dashboardHome.hero.browseCta')}
            </Button>
          )}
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
