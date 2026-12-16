import heartIcon from '../../assets/dashboard/heart.svg'
import type { HeartsBalance } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { useHeartRestore } from './useHeartRestore'

/**
 * "Practice to restore hearts" for a limited plan below its limit: the button, or a disabled one when today's
 * restores are used. Nothing when the hearts are full.
 */
export function HeartRestoreButton({ balance }: { balance: HeartsBalance }) {
  const { t } = useT()
  const restore = useHeartRestore()
  const { remaining, daily_limit: limit, restore: state } = balance
  if (typeof remaining !== 'number' || typeof limit !== 'number' || remaining >= limit) return null
  const used = !!state && state.restore_cap - state.restored_today <= 0
  // Always offered below the limit. With too few mistakes the start is refused and the friendly message explains why.
  return (
    <div className="dash__hearts-restore">
      <button type="button" className="dash__hearts-restore-btn" disabled={used || restore.pending} onClick={restore.begin}>
        <img src={heartIcon} alt="" draggable={false} />
        <span>{t('nav.heartsRestoreCta')}</span>
      </button>
    </div>
  )
}
