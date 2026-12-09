import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import type { ExamSkill } from '../../api'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { useProgressSummary } from '../progress/useProgressSummary'
import { DashboardCard } from './DashboardCard'
import { bandText } from './format'
import { SKILLS, type Skill } from './sampleData'

const API_SKILL: Record<Skill, ExamSkill> = {
  listening: 'LISTENING',
  reading: 'READING',
  writing: 'WRITING',
  speaking: 'SPEAKING',
}

export function SkillsCard() {
  const { t } = useT()
  const query = useProgressSummary('all')
  const skillName = (skill: Skill) => t(`dashboardHome.skill.${skill}`)

  let content
  if (query.isPending) {
    content = (
      <ul className="dh-skills-average" aria-busy="true">
        {SKILLS.map((skill) => (
          <li key={skill} className={`dh-skill-average dh-skill-average--${skill}`}>
            <span className="dh-skill-average__label">{skillName(skill)}</span>
            <Skeleton variant="rect" height={32} />
          </li>
        ))}
      </ul>
    )
  } else if (query.isError || !query.data) {
    content = (
      <ErrorState
        variant="inline"
        title={t('dashboardHome.skills.loadError')}
        message={t('dashboardHome.skills.loadErrorText')}
        retryLabel={t('common.tryAgain')}
        onRetry={() => void query.refetch()}
      />
    )
  } else {
    const averageBySkill = new Map(query.data.skills.map(({ skill, average_band }) => [skill, average_band]))
    content = (
      <ul className="dh-skills-average">
        {SKILLS.map((skill) => {
          const apiSkill = API_SKILL[skill]
          const average = averageBySkill.get(apiSkill)
          return (
            <li key={skill} className={`dh-skill-average dh-skill-average--${skill}`}>
              <span className="dh-skill-average__label">
                {skillName(skill)}
              </span>
              {average == null ? (
                <div className="dh-skill-average__track dh-skill-average__track--empty">
                  {t('dashboardHome.skills.noAverageShort')}
                </div>
              ) : (
                <div
                  className="dh-skill-average__track"
                  role="meter"
                  aria-label={skillName(skill)}
                  aria-valuemin={0}
                  aria-valuemax={9}
                  aria-valuenow={average}
                  aria-valuetext={bandText(average)}
                >
                  <span
                    className="dh-skill-average__fill"
                    style={{ width: `${Math.min(100, Math.max(0, (average / 9) * 100))}%` }}
                  >
                    <strong className="dh-skill-average__value">{bandText(average)}</strong>
                  </span>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <DashboardCard
      id="skills"
      title={t('dashboardHome.skills.title')}
      action={
        <Link to="/dashboard/progress" className="dh-card__action-link">
          {t('dashboardHome.skills.viewProgress')}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      }
      className="dh-card--skills"
    >
      {content}
    </DashboardCard>
  )
}
