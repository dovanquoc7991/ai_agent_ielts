import { useState } from 'react'
import { Flame, Snowflake } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { useGamification } from './hooks'
import { Confetti } from './VocabEffects'
import { didLevelUp, xpFraction } from './effectsLogic'
import './vocabulary.css'

/** At most this many snowflakes are drawn; the number in the text always carries the real count. */
const MAX_FREEZE_ICONS = 5

/**
 * Compact XP / level / streak card (GAM-20..23). Text always carries the numbers; the bar, flame and snowflakes are decorative.
 * Streak language is neutral: a zero streak is an invitation, never a loss.
 */
export function XpStreakCard({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const { t, formatNumber } = useT()
  const query = useGamification()
  const g = query.data
  const Heading = `h${headingLevel}` as const
  // Level-up is only celebrated when the level rises after a value was already shown (never on first load).
  const [seen, setSeen] = useState<number | null>(null)
  const [reached, setReached] = useState<number | null>(null)
  if (g && g.level !== seen) {
    setSeen(g.level)
    if (didLevelUp(seen, g.level)) setReached(g.level)
  }

  if (query.isPending) {
    return (
      <Card as="section" padding="md" className="vocab-xp" aria-busy="true">
        <div className="vocab-xp__grid" aria-hidden="true">
          <Skeleton variant="card" height={150} />
          <Skeleton variant="card" height={150} />
        </div>
      </Card>
    )
  }
  if (!g) return null

  const streakOn = g.streak.current > 0
  const freezes = g.streak.freezes_available
  return (
    <Card as="section" padding="md" className="vocab-xp" aria-labelledby="vocab-xp-h">
      {reached !== null && <Confetti count={24} />}
      <Heading id="vocab-xp-h" className="vocab-xp__title">
        {t('vocabulary.xp.title')}
      </Heading>
      <p className="vocab-xp__levelup" role="status">
        {reached !== null ? t('vocabulary.xp.levelUp', { level: formatNumber(reached) }) : ''}
      </p>
      <div className="vocab-xp__grid">
        <div className="vocab-xp__block vocab-xp__level" data-hue="violet">
          <div className="vocab-level">
            <span className="vocab-level__badge" data-pop={reached === g.level ? 'true' : undefined} aria-hidden="true">
              <span className="vocab-level__ring" />
              <span className="vocab-level__num">{formatNumber(g.level)}</span>
              <Emoji name="sparkles" size={20} className="vocab-level__spark" />
            </span>
            <div className="vocab-level__text">
              <p className="vocab-stats__value">{t('vocabulary.xp.level', { level: formatNumber(g.level) })}</p>
              <p className="vocab-card__note">{t('vocabulary.xp.total', { xp: formatNumber(g.xp_total) })}</p>
            </div>
          </div>
          <div className="vocab-xpbar" aria-hidden="true">
            <span className="vocab-xpbar__fill" style={{ transform: `scaleX(${xpFraction(g.xp_total, g.xp_to_next)})` }} />
          </div>
          <p className="vocab-card__note">
            {g.xp_to_next === null ? t('vocabulary.xp.top') : t('vocabulary.xp.toNext', { xp: formatNumber(g.xp_to_next) })}
          </p>
          <p className="vocab-card__note">{t('vocabulary.xp.today', { xp: formatNumber(g.today.xp) })}</p>
        </div>
        <div className="vocab-xp__block vocab-xp__streak" data-hue="amber" data-on={streakOn ? 'true' : 'false'}>
          <p className="vocab-stats__label">{t('vocabulary.xp.streak')}</p>
          <p className="vocab-stats__value vocab-streak__value">
            <Flame className="vocab-flame" size={28} aria-hidden="true" />{' '}
            {streakOn ? t('vocabulary.xp.streakDays', { count: formatNumber(g.streak.current) }) : t('vocabulary.xp.streakNone')}
          </p>
          <p className="vocab-card__note">{t('vocabulary.xp.longest', { count: formatNumber(g.streak.longest) })}</p>
          <p className="vocab-card__note vocab-freezes">
            <span className="vocab-freezes__icons" aria-hidden="true">
              {Array.from({ length: Math.min(freezes, MAX_FREEZE_ICONS) }, (_, i) => (
                <Snowflake key={i} size={16} />
              ))}
              {freezes > MAX_FREEZE_ICONS && <span>+{freezes - MAX_FREEZE_ICONS}</span>}
              {freezes === 0 && <Snowflake size={16} className="vocab-freezes__none" />}
            </span>
            {t('vocabulary.xp.freezes', { count: formatNumber(freezes) })}
          </p>
          <p className="vocab-card__note">{t('vocabulary.xp.freezesHelp')}</p>
        </div>
      </div>
    </Card>
  )
}
