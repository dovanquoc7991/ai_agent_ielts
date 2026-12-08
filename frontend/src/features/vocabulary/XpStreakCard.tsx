import { Flame, Snowflake, Sparkles } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import { useGamification } from './hooks'
import './vocabulary.css'

/**
 * Compact XP / level / streak card (GAM-20..23). Text always carries the numbers; the bar is decorative.
 * Streak language is neutral: a zero streak is an invitation, never a loss.
 */
export function XpStreakCard({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const { t, formatNumber } = useT()
  const query = useGamification()
  const g = query.data
  const Heading = `h${headingLevel}` as const
  if (!g) return null
  return (
    <Card as="section" padding="md" className="vocab-xp" aria-labelledby="vocab-xp-h">
      <Heading id="vocab-xp-h" className="vocab-xp__title">
        {t('vocabulary.xp.title')}
      </Heading>
      <div className="vocab-xp__grid">
        <div className="vocab-xp__block">
          <p className="vocab-stats__value">
            <Sparkles size={18} aria-hidden="true" /> {t('vocabulary.xp.level', { level: formatNumber(g.level) })}
          </p>
          <p className="vocab-card__note">{t('vocabulary.xp.total', { xp: formatNumber(g.xp_total) })}</p>
          <p className="vocab-card__note">
            {g.xp_to_next === null ? t('vocabulary.xp.top') : t('vocabulary.xp.toNext', { xp: formatNumber(g.xp_to_next) })}
          </p>
          <p className="vocab-card__note">{t('vocabulary.xp.today', { xp: formatNumber(g.today.xp) })}</p>
        </div>
        <div className="vocab-xp__block">
          <p className="vocab-stats__label">{t('vocabulary.xp.streak')}</p>
          <p className="vocab-stats__value">
            <Flame size={18} aria-hidden="true" />{' '}
            {g.streak.current > 0 ? t('vocabulary.xp.streakDays', { count: formatNumber(g.streak.current) }) : t('vocabulary.xp.streakNone')}
          </p>
          <p className="vocab-card__note">{t('vocabulary.xp.longest', { count: formatNumber(g.streak.longest) })}</p>
          <p className="vocab-card__note">
            <Snowflake size={14} aria-hidden="true" /> {t('vocabulary.xp.freezes', { count: formatNumber(g.streak.freezes_available) })}
          </p>
          <p className="vocab-card__note">{t('vocabulary.xp.freezesHelp')}</p>
        </div>
      </div>
    </Card>
  )
}
