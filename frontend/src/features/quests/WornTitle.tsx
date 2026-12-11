import { useT } from '../../i18n/i18nContext'
import { useLevel } from './hooks'
import { Medal } from './Medal'
import { asTierKey, medalOfTitle, TIER_NAMES } from './medals'
import './quests.css'

/** The title the learner chose to wear, behind its medal; nothing, medal included, until one is picked. */
export function WornTitle({ className }: { className?: string }) {
  const { t } = useT()
  const key = asTierKey(useLevel().data?.title_key)
  if (!key) return null
  const { family, tier } = medalOfTitle(key)
  const medal = t('quests.medalName', { family: t(`quests.family.${family}`), tier: t(`quests.medalTier.${TIER_NAMES[tier - 1]}`) })
  return (
    <span className={`worn-title ${className ?? ''}`} title={medal}>
      <Medal family={family} tier={tier} className="worn-title__medal" />
      <span>{t(`quests.medalTitle.${key}`)}</span>
    </span>
  )
}

/** The level in words, for the profile banner. */
export function BannerLevel({ className }: { className?: string }) {
  const { t, formatNumber } = useT()
  const level = useLevel().data
  return level ? <p className={className}>{t('quests.level', { level: formatNumber(level.level) })}</p> : null
}
