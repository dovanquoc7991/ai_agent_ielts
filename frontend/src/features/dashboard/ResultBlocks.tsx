import { Emoji } from '../../components/ui/Emoji'
import { useT } from '../../i18n/i18nContext'
import { DashboardCard, SoonButton } from './DashboardCard'
import { bandText, daysFromNow } from './format'
import { ProgressBar } from './StudyBlocks'
import { AI_FEEDBACK, COURSES, RECENT_RESULTS, RECOMMENDED, SKILL_EMOJI } from './sampleData'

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
  const { t, formatDate } = useT()
  return (
    <DashboardCard id="results" emoji="scroll" title={t('dashboardHome.results.title')} status="sample">
      <ul className="dh-list">
        {RECENT_RESULTS.map((r) => (
          <li key={r.id} className="dh-row dh-row--result">
            <Emoji name={SKILL_EMOJI[r.skill]} size={20} />
            <div className="dh-row__main">
              <p className="dh-row__name">{t(r.nameKey)}</p>
              <p className="dh-row__meta">
                {t(`dashboardHome.skill.${r.skill}`)} ·{' '}
                {formatDate(daysFromNow(-r.daysAgo), { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
            </div>
            <BandChip band={r.band} ai={r.ai} />
          </li>
        ))}
      </ul>
      <p className="dh-footnote">{t('dashboardHome.aiFootnote')}</p>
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
