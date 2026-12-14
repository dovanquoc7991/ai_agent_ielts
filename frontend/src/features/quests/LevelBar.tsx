import type { LevelInfo } from '../../api'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'

/** Level number, progress to the next level and the XP still needed. */
export function LevelBar({ info, className }: { info: LevelInfo; className?: string }) {
  const { t, formatNumber } = useT()
  const label = t('quests.level', { level: formatNumber(info.level) })
  const into = info.xp_total - info.level_start
  const span = info.xp_to_next === null ? Math.max(1, into) : into + info.xp_to_next
  return (
    <div className={cx('level-bar', className)}>
      <p className="level-bar__row">
        <strong>{label}</strong>
        <span>{t('quests.totalXp', { xp: formatNumber(info.xp_total) })}</span>
      </p>
      <progress className="level-bar__bar" value={info.xp_to_next === null ? span : into} max={span} aria-label={label} />
      <p className="level-bar__next">
        {info.xp_to_next === null
          ? t('quests.topLevel')
          : t('quests.toNext', { xp: formatNumber(info.xp_to_next), level: formatNumber(info.level + 1) })}
      </p>
    </div>
  )
}
