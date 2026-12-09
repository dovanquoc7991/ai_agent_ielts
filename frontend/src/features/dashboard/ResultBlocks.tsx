import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { ErrorState } from '../../components/ui/ErrorState'
import { Emoji } from '../../components/ui/Emoji'
import { relativeText } from '../../components/ui/RelativeTime'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { useProgressSummary } from '../progress/useProgressSummary'
import { DashboardCard, SoonButton } from './DashboardCard'
import { bandText } from './format'
import { ProgressBar } from './StudyBlocks'
import { AI_FEEDBACK, COURSES, RECOMMENDED, SKILL_EMOJI } from './sampleData'

/** Band chip; AI-scored bands get a visible "*" (explained by the footnote) and spoken text. */
function BandChip({ band, ai }: { band: number; ai: boolean }) {
  const { t } = useT()
  return (
    <span className="dh-band">
      {t('dashboardHome.band', { band: bandText(band) })}
      {ai && (
        <>
          <span aria-hidden="true">*</span>
          <span className="visually-hidden"> {t('dashboardHome.aiEstimateSr')}</span>
        </>
      )}
    </span>
  )
}

export function RecentResultsBlock() {
  const { t, locale } = useT()
  const [now] = useState(() => Date.now())
  const query = useProgressSummary('all')
  const results =
    query.data?.history
      .filter((result) => result.status === 'SUBMITTED' || result.status === 'EXPIRED')
      .sort(
        (a, b) =>
          new Date(b.submitted_at ?? b.started_at).getTime() - new Date(a.submitted_at ?? a.started_at).getTime(),
      )
      .slice(0, 3) ?? []

  let content
  if (query.isPending) {
    content = (
      <ul className="dh-list" aria-busy="true">
        {Array.from({ length: 3 }, (_, index) => (
          <li key={index} className="dh-row dh-row--result">
            <div className="dh-row__main">
              <Skeleton variant="text" width="56%" />
              <Skeleton variant="text" width="36%" />
            </div>
            <Skeleton variant="rect" width={68} height={44} />
          </li>
        ))}
      </ul>
    )
  } else if (query.isError || !query.data) {
    content = (
      <ErrorState
        variant="inline"
        title={t('dashboardHome.results.loadError')}
        message={t('dashboardHome.results.loadErrorText')}
        retryLabel={t('common.tryAgain')}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    )
  } else if (results.length === 0) {
    content = <p className="dh-results-empty">{t('dashboardHome.results.empty')}</p>
  } else {
    content = (
      <>
        <ul className="dh-list">
          {results.map((result) => {
            const date = result.submitted_at ?? result.started_at
            const band = result.band === null ? null : bandText(result.band)
            return (
              <li key={result.attempt_id} className="dh-row dh-row--result">
                <div className="dh-row__main">
                  <p className="dh-row__name">{result.exam.title}</p>
                  <p className="dh-row__meta">
                    <time dateTime={date}>{relativeText(date, now, locale)}</time>
                  </p>
                </div>
                <span
                  className="dh-band"
                  aria-label={
                    band === null
                      ? t('dashboardHome.results.noBand')
                      : t('dashboardHome.band', { band })
                  }
                >
                  {band ?? '—'}
                </span>
              </li>
            )
          })}
        </ul>
        <p className="dh-footnote">{t('progressPage.estimate')}</p>
      </>
    )
  }

  return (
    <DashboardCard
      id="results"
      title={t('dashboardHome.results.title')}
      action={
        <Link to="/dashboard/progress" className="dh-card__action-link">
          {t('dashboardHome.results.viewAll')}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      }
      className="dh-card--results"
    >
      {content}
    </DashboardCard>
  )
}

export function AiFeedbackBlock() {
  const { t } = useT()
  const skill = t(`dashboardHome.skill.${AI_FEEDBACK.skill}`)
  return (
    <DashboardCard id="feedback" emoji="sparkles" title={t('dashboardHome.feedback.title')} status="sample">
      <div className="dh-feedback">
        <p className="dh-feedback__lead">
          <Emoji name={SKILL_EMOJI[AI_FEEDBACK.skill]} size={20} />
          <span>{t('dashboardHome.feedback.latest', { skill })}</span>
          <BandChip band={AI_FEEDBACK.band} ai />
        </p>
        <dl className="dh-feedback__points">
          <div className="dh-feedback__point dh-feedback__point--good">
            <dt>{t('dashboardHome.feedback.strength')}</dt>
            <dd>{t('dashboardHome.feedback.strengthText')}</dd>
          </div>
          <div className="dh-feedback__point dh-feedback__point--improve">
            <dt>{t('dashboardHome.feedback.improve')}</dt>
            <dd>{t('dashboardHome.feedback.improveText')}</dd>
          </div>
        </dl>
        <p className="dh-footnote">{t('dashboardHome.aiFootnote')}</p>
      </div>
    </DashboardCard>
  )
}

export function RecommendedBlock() {
  const { t } = useT()
  return (
    <DashboardCard id="recommended" emoji="light-bulb" title={t('dashboardHome.recommended.title')} status="soon">
      <ul className="dh-list">
        {RECOMMENDED.map((r) => (
          <li key={r.id} className="dh-row dh-row--soon">
            <Emoji name={r.emoji} size={20} />
            <span className="dh-row__name">{t(r.nameKey)}</span>
          </li>
        ))}
      </ul>
    </DashboardCard>
  )
}

export function CoursesBlock() {
  const { t, formatNumber } = useT()
  return (
    <DashboardCard id="courses" emoji="graduation-cap" title={t('dashboardHome.courses.title')} status="soon">
      <ul className="dh-list">
        {COURSES.map((c) => {
          const name = t(c.nameKey)
          return (
            <li key={c.id} className="dh-activity dh-row--soon">
              <Emoji name="graduation-cap" size={20} />
              <div className="dh-activity__main">
                <p className="dh-activity__name">{name}</p>
                <ProgressBar percent={c.percent} />
                <p className="dh-activity__meta">{t('dashboardHome.courses.progress', { percent: formatNumber(c.percent) })}</p>
              </div>
              <SoonButton label={t('dashboardHome.continueLearning.actionLabel', { name })}>
                {t('dashboardHome.continueLearning.action')}
              </SoonButton>
            </li>
          )
        })}
      </ul>
    </DashboardCard>
  )
}
